import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { InitialLimitsPlanService } from '../../initial-limits/initial-limits-plan.service';
import { creditKit, type CreditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres (ledger currency of the fixture is USD): who is a candidate for the initial limits and what the plan proposes; it writes nothing.
let f: PartnerFixture;
let kit: CreditKit;
let service: InitialLimitsPlanService;

const turnover = (
    erpId: string,
    minor: number,
    days: number,
    documents: number,
    cur = '840',
): Promise<unknown> =>
    kit.sql(
        `INSERT INTO settlement_turnover_daily VALUES ($1, CURRENT_DATE - $2::int, $3, $4, $5)`,
        [erpId, days, cur, minor, documents],
    );
const erpOf = async (counterpartyId: number): Promise<string> =>
    (
        await kit.sql<{ erpId: string }>('SELECT "erpId" FROM counterparty WHERE id = $1', [
            counterpartyId,
        ])
    )[0].erpId;
const snapshot = async (): Promise<string> =>
    JSON.stringify(
        await kit.sql(
            'SELECT c."creditLimit", c."debtDaysLimit", c.version FROM contract c ORDER BY c.id',
        ),
    );

beforeAll(async () => {
    f = await createPartnerFixture('partners_initial_limits');
    kit = creditKit(() => f);
    service = new InitialLimitsPlanService(f.connection);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function second(partnerId: number, name: string): Promise<number> {
    const id = await kit.managed(name);
    await kit.sql(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, CURRENT_DATE)`,
        [partnerId, id],
    );
    return id;
}

describe('initial limits plan', () => {
    it('proposes per counterparty, rolls up the partner and writes nothing', async () => {
        const a = await kit.bare('A');
        const bId = await second(a.partnerId, 'B');
        await kit.contract(a.counterpartyId, { creditLimit: '0' }, true);
        await kit.contract(bId, { creditLimit: null });
        await turnover(await erpOf(a.counterpartyId), 6_000_000, 10, 3);
        await turnover(await erpOf(bId), 3_000_000, 20, 3);
        const before = await snapshot();

        const [partner] = await service.plan(f.ctx, {
            paymentCycles: async () => new Map([[await erpOf(a.counterpartyId), 4]]),
        });

        const [pa, pb] = partner.counterparties;
        expect(pa.apply).toBe('auto');
        expect(pa.proposal.amountMinor).toBe(2_200_000n);
        expect(pa.proposal.termDays).toBe(4);
        expect(pb.proposal.amountMinor).toBe(1_100_000n);
        expect(pb.proposal.termDays).toBe(3);
        expect(pb.proposal.termSource).toBe('placeholder');
        expect(partner.rollup).toEqual({ amountMinor: 3_300_000n, termDays: 4 });
        expect(await snapshot()).toBe(before);
    });

    it('lists a counterparty above the auto line as manual and keeps it out of the roll-up', async () => {
        const a = await kit.bare('A');
        await kit.contract(a.counterpartyId, { creditLimit: null }, true);
        await turnover(await erpOf(a.counterpartyId), 150_000_000, 5, 5);
        const [partner] = await service.plan(f.ctx);
        expect(partner.counterparties[0].apply).toBe('manual');
        expect(partner.rollup).toEqual({ amountMinor: 0n, termDays: null });
    });

    it('ignores turnover older than three months and in another currency', async () => {
        const a = await kit.bare('A');
        await kit.contract(a.counterpartyId, { creditLimit: null }, true);
        const erp = await erpOf(a.counterpartyId);
        await turnover(erp, 5_000_000, 200, 5);
        await turnover(erp, 5_000_000, 5, 5, '643');
        const [partner] = await service.plan(f.ctx);
        expect(partner.counterparties[0].apply).toBe('no-history');
    });

    it('reports a counterparty without a credit contract and skips partners that already have limits', async () => {
        const noContract = await kit.bare('NoContract');
        await turnover(await erpOf(noContract.counterpartyId), 600_000, 5, 3);
        const limited = await kit.bare('Limited');
        await kit.contract(limited.counterpartyId, { creditLimit: '500000' }, true);
        await turnover(await erpOf(limited.counterpartyId), 600_000, 5, 3);
        const figured = await kit.bare('Figured');
        await kit.contract(figured.counterpartyId, { creditLimit: null }, true);
        await kit.sql('UPDATE partner SET "creditLimitAmount" = 1000 WHERE id = $1', [
            figured.partnerId,
        ]);

        const plan = await service.plan(f.ctx);
        expect(plan.map(p => p.partnerId)).toEqual([noContract.partnerId]);
        expect(plan[0].counterparties[0].apply).toBe('no-contract');
    });

    it('limits the plan to the given partners and refuses a result past the ceiling', async () => {
        const a = await kit.bare('A');
        const b = await kit.bare('B');
        await kit.contract(a.counterpartyId, { creditLimit: null }, true);
        await kit.contract(b.counterpartyId, { creditLimit: null }, true);
        const only = await service.plan(f.ctx, { partnerIds: [b.partnerId] });
        expect(only.map(p => p.partnerId)).toEqual([b.partnerId]);
        await expect(service.plan(f.ctx, { maxRows: 1 })).rejects.toThrow();
    });

    it('counts six months of turnover, not seven, and treats returns above sales as no history', async () => {
        const a = await kit.bare('A');
        const b = await kit.bare('B');
        await kit.contract(a.counterpartyId, { creditLimit: null }, true);
        await kit.contract(b.counterpartyId, { creditLimit: null }, true);
        await turnover(await erpOf(a.counterpartyId), 6_000_000, 170, 3);
        await turnover(await erpOf(a.counterpartyId), 90_000_000, 200, 3);
        await turnover(await erpOf(b.counterpartyId), 6_000_000, 10, 2);
        await turnover(await erpOf(b.counterpartyId), -9_000_000, 20, 0);
        const plan = await service.plan(f.ctx);
        const byPartner = (id: number) => plan.find(p => p.partnerId === id)?.counterparties[0];
        expect(byPartner(a.partnerId)?.proposal.amountMinor).toBe(2_200_000n);
        expect(byPartner(b.partnerId)?.apply).toBe('no-history');
    });

    it('limits the plan to counterparties in the chosen group and its subgroups', async () => {
        const inRoot = await kit.bare('InRoot');
        const inChild = await kit.bare('InChild');
        const outside = await kit.bare('Outside');
        await kit.sql(
            `INSERT INTO counterparty_group_erp ("erpId", "name", "parentId") VALUES ('group-child', 'child', 'group-root'), ('group-other', 'other', NULL)`,
        );
        for (const [who, group] of [
            [inRoot, 'group-root'],
            [inChild, 'group-child'],
            [outside, 'group-other'],
        ] as const) {
            await kit.contract(who.counterpartyId, { creditLimit: null }, true);
            await kit.sql('UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1', [
                who.counterpartyId,
                group,
            ]);
            await turnover(await erpOf(who.counterpartyId), 6_000_000, 10, 3);
        }
        const scoped = await service.plan(f.ctx, { groupErpIds: ['group-root'] });
        expect(scoped.map(p => p.partnerId).sort()).toEqual(
            [inRoot.partnerId, inChild.partnerId].sort(),
        );
        expect(await service.plan(f.ctx)).toHaveLength(3);
    });
});
