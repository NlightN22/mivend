import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropTestSchema } from 'shared';

import { CountFactMembersService } from '../../count-fact-members.service';
import { PartnerLinksService } from '../../partner-links.service';
import { CountFactService } from '../../count-fact.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the partner set of a node per month end, and the sets the count call is asked with.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_count_fact');
});

beforeEach(async () => {
    await f.reset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
});

afterEach(() => vi.useRealTimers());

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const customerId = async (erpId: string): Promise<number> =>
    (await f.dataSource.query(`SELECT "id" FROM "counterparty" WHERE "erpId" = $1`, [erpId]))[0].id;

async function member(
    territoryId: number,
    erpId: string,
    from: string,
    to: string | null,
    kind = 'primary',
): Promise<void> {
    await f.dataSource.query(
        `INSERT INTO "territory_member" ("uuid", "territoryId", "counterpartyId", "channelId", "kind", "validFrom", "validTo")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)`,
        [territoryId, await customerId(erpId), f.channel, kind, from, to],
    );
}

// cp-2 leaves the primary territory on 2026-11-15 (the end is exclusive) for another one of the channel.
async function moveSecondCustomer(): Promise<void> {
    const [{ id: other }] = await f.dataSource.query(
        `INSERT INTO "territory" ("uuid", "name", "departmentErpId", "channelId", "headAdministratorId", "type")
         VALUES (gen_random_uuid(), 'other', 'dept-1', $1, '1', 'primary') RETURNING "id"`,
        [f.channel],
    );
    await member(f.primary, 'cp-2', '2026-01-01', '2026-11-15');
    await member(other, 'cp-2', '2026-11-15', null);
}

describe('count fact partner sets', () => {
    it('holds the members of the territory on each day: the end is exclusive and other territories do not count', async () => {
        await moveSecondCustomer();
        await member(f.primary, 'cp-1', '2020-01-01', '2020-02-01', 'product');
        const members = new CountFactMembersService(
            f.connection,
            new PartnerLinksService(f.connection),
        );
        const byDay = await members.onDays(f.ctx, f.primary, [
            '2026-10-31',
            '2026-11-14',
            '2026-11-15',
            '2026-12-10',
        ]);
        const [u1, u2] = [await f.partnerUuid(1), await f.partnerUuid(2)];
        const both = [
            { partner: u1, ids: ['cp-1'] },
            { partner: u2, ids: ['cp-2'] },
        ].sort((a, b) => a.partner.localeCompare(b.partner));
        expect([...(byDay ?? [])]).toEqual([
            ['2026-10-31', both],
            ['2026-11-14', both],
            ['2026-11-15', [{ partner: u1, ids: ['cp-1'] }]],
            ['2026-12-10', [{ partner: u1, ids: ['cp-1'] }]],
        ]);
    });

    it('lists the counterparties of one partner by the day of their link, and a partner without one with no ids', async () => {
        const partner = await f.partnerUuid(1);
        const [{ id: second }] = await f.dataSource.query(
            `SELECT id FROM counterparty WHERE "erpId" = 'cp-2'`,
        );
        const [{ id: partnerId }] = await f.dataSource.query(
            `SELECT id FROM partner WHERE uuid = $1`,
            [partner],
        );
        await f.dataSource.query(`DELETE FROM partner_counterparty WHERE "counterpartyId" = $1`, [
            second,
        ]);
        await f.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, '2026-11-01')`,
            [partnerId, second],
        );
        const members = new CountFactMembersService(
            f.connection,
            new PartnerLinksService(f.connection),
        );
        const byDay = await members.onDays(f.ctx, f.primary, ['2026-10-31', '2026-11-30']);
        expect([...(byDay ?? [])]).toEqual([
            ['2026-10-31', [{ partner, ids: ['cp-1'] }]],
            ['2026-11-30', [{ partner, ids: ['cp-1', 'cp-2'] }]],
        ]);
        await f.dataSource.query(`DELETE FROM partner_counterparty WHERE "partnerId" = $1`, [
            partnerId,
        ]);
        expect([...((await members.onDays(f.ctx, f.primary, ['2026-11-30'])) ?? [])]).toEqual([
            ['2026-11-30', [{ partner, ids: [] }]],
        ]);
    });

    it('has no set for a product territory', async () => {
        const members = new CountFactMembersService(
            f.connection,
            new PartnerLinksService(f.connection),
        );
        expect(await members.onDays(f.ctx, f.primary + 1, ['2026-12-10'])).toBeNull();
    });
});

describe('count fact over the sets of a territory', () => {
    const lines = [
        { id: 1, parentLineId: null, kind: 'department', subjectId: 'dept-1' },
        { id: 2, parentLineId: 1, kind: 'manager', subjectId: 'erp-1' },
    ];

    function service(asked: Array<Record<string, unknown>>): CountFactService {
        return new CountFactService(
            f.connection as never,
            {
                visibleScope: async () => ({ visible: null, managers: null }),
                resolveGroups: async () => ({
                    state: 'OK',
                    productCategoryIds: [],
                    customerGroupIds: [],
                    empty: false,
                }),
            } as never,
            {
                countActiveUnits: async (request: Record<string, unknown>) => {
                    asked.push(request);
                    return { outcome: 'OK', rows: [] };
                },
            } as never,
            new CountFactMembersService(f.connection, new PartnerLinksService(f.connection)),
            f.rows,
        );
    }

    async function read(asked: Array<Record<string, unknown>>) {
        const outcomes = await service(asked).read(f.ctx, {
            version: {
                snapshot: {
                    kpis: {
                        act: {
                            name: 'Active',
                            unit: 'count',
                            additive: false,
                            factSource: 'activeUnits',
                            definitionVersion: 1,
                            filters: [],
                            count: {
                                countingUnit: 'partner',
                                window: 'calendarMonth',
                                thresholdAmount: null,
                            },
                        },
                    },
                    sets: {},
                    assignee: { erpId: 'erp-1' },
                },
            } as never,
            plan: {
                territoryId: f.primary,
                periodStart: '2026-10-01',
                periodEnd: '2026-12-31',
            } as never,
            code: 'act',
            lines: lines as never,
            read: { budget: { remaining: 25, exceeded: false }, scope: null },
        });
        return outcomes(1);
    }

    it('has no figure while a product territory holds a range of its customers', async () => {
        await f.setBrand(10, '2026-10-01');
        const asked: Array<Record<string, unknown>> = [];
        expect(await read(asked)).toMatchObject({
            fact: null,
            reason: 'product range not counted',
        });
        expect(asked).toHaveLength(0);
    });

    it('sends one set per distinct month-end membership, in one call, and counts a missing row as zero', async () => {
        await f.dataSource.query(`DELETE FROM "territory_member" WHERE "territoryId" = $1`, [
            f.primary + 1,
        ]);
        await moveSecondCustomer();
        const asked: Array<Record<string, unknown>> = [];
        const outcome = await read(asked);
        expect(asked).toHaveLength(1);
        const ofPartner = [
            { partner: await f.partnerUuid(1), ids: ['cp-1'] },
            { partner: await f.partnerUuid(2), ids: ['cp-2'] },
        ].sort((a, b) => a.partner.localeCompare(b.partner));
        expect(asked[0].sets).toEqual([
            ...ofPartner.map((p, i) => ({ setId: `r0.${i}`, unitIds: p.ids })),
            { setId: 'r1.0', unitIds: ['cp-1'] },
        ]);
        expect(outcome.count?.months.map(m => [m.month, m.fact, m.base])).toEqual([
            ['2026-10', 0, 2],
            ['2026-11', 0, 1],
            ['2026-12', 0, 1],
        ]);
    });
});
