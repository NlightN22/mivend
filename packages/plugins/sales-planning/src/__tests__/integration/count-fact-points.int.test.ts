import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { CountFactMembersService } from '../../count-fact-members.service';
import { PartnerLinksService } from '../../partner-links.service';
import { CountFactService } from '../../count-fact.service';
import { deliveryPointBase } from '../../count-fact-points';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: the delivery-point base counts active points; a counterparty without any counts as one unit.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('count_fact_points');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function point(counterpartyErpId: string, erpId: string, active: boolean): Promise<void> {
    await f.dataSource.query(
        `INSERT INTO "trading_point" ("uuid", "erpId", "counterpartyId", "name", "address", "isActive")
         SELECT gen_random_uuid(), $2, c."id", $2, 'address', $3 FROM "counterparty" c WHERE c."erpId" = $1`,
        [counterpartyErpId, erpId, active],
    );
}

describe('delivery-point base', () => {
    it('counts the active points plus one unit per member for address-less lines', async () => {
        await point('cp-1', 'tp-1', true);
        await point('cp-1', 'tp-2', true);
        await point('cp-1', 'tp-3', false);
        expect(await deliveryPointBase(f.connection, f.ctx, ['cp-1', 'cp-2'])).toBe(4);
    });

    it('counts only the member units when every point is inactive', async () => {
        await point('cp-1', 'tp-1', false);
        expect(await deliveryPointBase(f.connection, f.ctx, ['cp-1', 'cp-2'])).toBe(2);
    });

    it('ignores the points of counterparties outside the members', async () => {
        await point('cp-2', 'tp-9', true);
        await point('cp-2', 'tp-8', true);
        expect(await deliveryPointBase(f.connection, f.ctx, ['cp-1'])).toBe(1);
    });

    it('is zero without members', async () => {
        expect(await deliveryPointBase(f.connection, f.ctx, [])).toBe(0);
    });
});

describe('delivery-point fact against its base', () => {
    it('keeps the fact within the base when a counterparty with two points also has address-less lines', async () => {
        await point('cp-1', 'tp-1', true);
        await point('cp-1', 'tp-2', true);
        const service = new CountFactService(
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
                countActiveUnits: async () => ({
                    outcome: 'OK',
                    rows: [
                        {
                            setId: '',
                            periodStart: new Date('2026-12-01T00:00:00Z'),
                            activeUnits: 3,
                        },
                    ],
                }),
            } as never,
            new CountFactMembersService(f.connection, new PartnerLinksService(f.connection)),
            f.rows,
        );
        const outcome = (
            await service.read(f.ctx, {
                version: {
                    snapshot: {
                        kpis: {
                            act: {
                                name: 'Points',
                                unit: 'count',
                                additive: false,
                                factSource: 'activeUnits',
                                definitionVersion: 1,
                                filters: [],
                                count: {
                                    countingUnit: 'delivery-point',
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
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                } as never,
                code: 'act',
                lines: [
                    { id: 1, parentLineId: null, kind: 'department', subjectId: 'dept-1' },
                    { id: 2, parentLineId: 1, kind: 'manager', subjectId: 'erp-1' },
                ] as never,
                read: { budget: { remaining: 25, exceeded: false }, scope: null },
            })
        )(1);
        const month = outcome.count?.months.find(m => m.month === '2026-12');
        expect(month).toMatchObject({ fact: 3, base: 3 });
        expect((month?.fact ?? 0) / (month?.base ?? 1)).toBeLessThanOrEqual(1);
    });
});
