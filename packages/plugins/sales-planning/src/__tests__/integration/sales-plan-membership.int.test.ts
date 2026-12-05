import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Territory, TerritoryTransferRequest } from '@mivend/plugin-territories';
import { dropTestSchema } from 'shared';

import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres, a running period: a transfer made today splits the member days between the two plans.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_membership');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const iso = (date: Date): string => new Intl.DateTimeFormat('en-CA').format(date);
const now = new Date();
const today = iso(now);
const period = {
    from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
    to: iso(new Date(now.getFullYear(), now.getMonth() + 2, 0)),
};

async function targetTerritory(): Promise<number> {
    const saved = await f.dataSource.getRepository(Territory).save(
        new Territory({
            name: 'target',
            departmentErpId: 'dept-1',
            channelId: f.channel,
            headAdministratorId: '1',
            type: 'primary',
        }),
    );
    await f.dataSource.query(
        `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom") VALUES (gen_random_uuid(), $1, '2', '2026-01-01')`,
        [saved.id],
    );
    return Number(saved.id);
}

async function moveToday(target: number): Promise<void> {
    const [customer] = await f.dataSource.query(
        `SELECT "id" FROM "counterparty" WHERE "erpId" = 'cp-1'`,
    );
    const row = await f.dataSource.getRepository(TerritoryTransferRequest).save(
        new TerritoryTransferRequest({
            number: '0010000001',
            fromTerritoryId: f.primary,
            toTerritoryId: target,
            channelId: f.channel,
            counterparties: [{ counterpartyId: customer.id, erpId: 'cp-1', name: 'cp-1' }],
            reason: 'Rebalance',
            effectiveDate: today,
            status: 'submitted',
            version: 1,
            initiatorAdministratorId: '1',
        }),
    );
    await f.transfers.applyDecision(f.ctx, {
        transferId: Number(row.id),
        version: 1,
        outcome: 'approved',
        comment: null,
    });
}

const create = async (territoryId: number): Promise<{ planId: number; versionId: number }> => {
    const { plan, version } = await f.plans.createPlan(f.ctx, {
        periodStart: period.from,
        periodEnd: period.to,
        departmentErpId: 'dept-1',
        territoryId,
        ownerAdministratorId: '9',
        basis: 'orders',
        kpiCodes: ['turnover'],
        createdByAdministratorId: '1',
    });
    return { planId: plan.id as number, versionId: version.id as number };
};

const days = async (versionId: number, territoryId: number): Promise<unknown> =>
    (await f.rows.rangesFor(f.ctx, versionId, territoryId, ['cp-1'], period))?.membership?.get(
        'cp-1',
    );

const close = (versionId: number): Promise<unknown> =>
    f.dataSource.query(`UPDATE "sales_plan_version" SET "status" = 'returned' WHERE "id" = $1`, [
        versionId,
    ]);

describe('a transfer inside a running period', () => {
    it('keeps the former holder line with the days before the move, a revision too', async () => {
        const former = await create(f.primary);
        await moveToday(await targetTerritory());
        expect(await days(former.versionId, f.primary)).toEqual([
            { from: '2026-01-01', to: today },
        ]);
        await close(former.versionId);
        const next = await f.plans.revise(f.ctx, former.planId, null, '1');
        expect(next.snapshot?.members).toEqual(['cp-1']);
        expect(await days(next.id as number, f.primary)).toEqual([
            { from: '2026-01-01', to: today },
        ]);
    });

    it('gives the new holder a line only from a revision, counted from the join day', async () => {
        const target = await targetTerritory();
        const holder = await create(target);
        await moveToday(target);
        await close(holder.versionId);
        expect((await f.rows.rangesFor(f.ctx, holder.versionId, target, [], period)) ?? null).toBe(
            null,
        );
        const next = await f.plans.revise(f.ctx, holder.planId, null, '1');
        expect(next.snapshot?.members).toEqual(['cp-1']);
        expect(await days(next.id as number, target)).toEqual([{ from: today, to: null }]);
    });
});
