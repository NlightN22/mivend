import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SalesChannel, Territory, TerritoryTransferRequest } from '@mivend/plugin-territories';
import { dropTestSchema, mirrorPartnerOf } from 'shared';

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

const iso = (date: Date): string => date.toISOString().slice(0, 10);
const now = new Date();
const today = iso(now);
const period = {
    from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))),
    to: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0))),
};

async function targetTerritory(channelId = f.channel): Promise<number> {
    const saved = await f.dataSource.getRepository(Territory).save(
        new Territory({
            name: 'target',
            departmentErpId: 'dept-1',
            channelId,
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
            partners: [
                {
                    partnerId: await mirrorPartnerOf(f.dataSource, customer.id),
                    partnerUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
                    number: '700000001',
                    name: 'mirror',
                },
            ],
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

const days = async (territoryId: number): Promise<unknown> => {
    const partner = await f.partnerUuid(1);
    return (await f.rows.rangesFor(f.ctx, territoryId, [partner], period))?.membership.get(
        `${partner}|cp-1`,
    );
};

const close = (versionId: number): Promise<unknown> =>
    f.dataSource.query(`UPDATE "sales_plan_version" SET "status" = 'returned' WHERE "id" = $1`, [
        versionId,
    ]);

describe('a transfer inside a running period', () => {
    it('keeps the former holder line with the days before the move, a revision too', async () => {
        const former = await create(f.primary);
        await moveToday(await targetTerritory());
        expect(await days(f.primary)).toEqual([{ from: '2026-01-01', to: today }]);
        await close(former.versionId);
        const next = await f.plans.revise(f.ctx, former.planId, null, '1');
        expect(next.snapshot?.members).toEqual([await f.partnerUuid(1)]);
        expect(await days(f.primary)).toEqual([{ from: '2026-01-01', to: today }]);
    });

    it('gives the new holder a line only from a revision, counted from the join day', async () => {
        const target = await targetTerritory();
        const holder = await create(target);
        await moveToday(target);
        await close(holder.versionId);
        expect((await f.rows.rangesFor(f.ctx, target, [], period)) ?? null).toBe(null);
        const next = await f.plans.revise(f.ctx, holder.planId, null, '1');
        expect(next.snapshot?.members).toEqual([await f.partnerUuid(1)]);
        expect(await days(target)).toEqual([{ from: today, to: null }]);
    });
});

describe('days nobody held the customer', () => {
    const record = (
        territoryId: number,
        from: string,
        to: string | null,
        channel = f.channel,
    ): Promise<unknown> =>
        f.dataSource.query(
            `INSERT INTO "territory_member" ("uuid", "territoryId", "counterpartyId", "channelId", "kind", "validFrom", "validTo")
             SELECT gen_random_uuid(), $1, "id", $2, 'primary', $3, $4 FROM "counterparty" WHERE "erpId" = 'cp-1'`,
            [territoryId, channel, from, to],
        );
    const forget = async (): Promise<unknown> => {
        await f.dataSource.query(`DELETE FROM "partner_territory_member"`);
        return f.dataSource.query(`DELETE FROM "territory_member"`);
    };

    it('counts a first assignment made today from the period start, records untouched', async () => {
        await forget();
        await record(f.primary, today, null);
        expect(await days(f.primary)).toEqual([{ from: period.from, to: null }]);
        const [row] = await f.dataSource.query(
            `SELECT "validFrom"::text AS "from" FROM "territory_member"`,
        );
        expect(row.from).toBe(today);
    });

    it('leaves the former holder its days and ignores other channels and empty records', async () => {
        const target = await targetTerritory();
        const other = await f.dataSource
            .getRepository(SalesChannel)
            .save(new SalesChannel({ name: 'retail', active: true }));
        const elsewhere = await targetTerritory(Number(other.id));
        const gap = `${period.from.slice(0, 8)}02`;
        await forget();
        await record(f.primary, '2026-01-01', gap);
        await record(elsewhere, '2026-01-01', null, Number(other.id));
        await record(await targetTerritory(), today, today);
        await record(target, today, null);
        expect(await days(f.primary)).toEqual([{ from: '2026-01-01', to: gap }]);
        expect(await days(target)).toEqual([{ from: gap, to: null }]);
    });
});

describe('an assignee who started after the period start', () => {
    it('has a manager line in a plan created inside the running period', async () => {
        const territory = await targetTerritory();
        await f.dataSource.query(
            `UPDATE "territory_assignee" SET "validFrom" = $2 WHERE "territoryId" = $1`,
            [territory, today],
        );
        const { versionId } = await create(territory);
        const kinds = await f.dataSource.query(
            `SELECT DISTINCT "kind" FROM "sales_plan_line" WHERE "versionId" = $1`,
            [versionId],
        );
        expect(kinds.map((row: { kind: string }) => row.kind)).toContain('manager');
    });
});
