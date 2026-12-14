import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ctxQuery, dropTestSchema, withAggregateLock } from 'shared';

import { COMPOSITION_DROPS_LINES, CompositionDropsLinesError } from '../../composition-errors';
import { planLockKey } from '../../sales-plan.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';
import { frozenPairs } from './composition-reads';

// Real Postgres: a refresh never loses entered amounts unconfirmed, and kept customer lines keep their range split.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_composition_drop');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const refused = { extensions: { code: COMPOSITION_DROPS_LINES } };

const setAmount = (
    versionId: number,
    kind: string,
    amount: number,
    ctx = f.ctx,
): Promise<unknown> =>
    ctxQuery(
        f.connection,
        ctx,
        `UPDATE "sales_plan_line" SET "amount" = $3 WHERE "versionId" = $1 AND "kind" = $2`,
        [versionId, kind, amount],
    );
const unassign = (): Promise<unknown> => f.dataSource.query(`DELETE FROM "territory_assignee"`);
const leavePrimary = (erpId: string): Promise<unknown> =>
    f.dataSource.query(
        `DELETE FROM "partner_territory_member" WHERE "territoryId" = $1
            AND "partnerId" IN (SELECT pc."partnerId" FROM "partner_counterparty" pc
                JOIN "counterparty" c ON c."id" = pc."counterpartyId" WHERE c."erpId" = $2)`,
        [f.primary, erpId],
    );
const amounts = (versionId: number): Promise<Array<{ kind: string; amount: string }>> =>
    f.dataSource.query(
        `SELECT "kind", "amount" FROM "sales_plan_line" WHERE "versionId" = $1 ORDER BY "id"`,
        [versionId],
    );
const refusalOf = async (run: Promise<unknown>): Promise<CompositionDropsLinesError> => {
    const error = await run.then(
        () => null,
        (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(CompositionDropsLinesError);
    return error as CompositionDropsLinesError;
};

describe('refresh that would drop amounts', () => {
    it('is refused without changing anything and goes through with the confirmation of what it showed', async () => {
        const { versionId } = await f.createPlan();
        await setAmount(versionId, 'partner', 500);
        await leavePrimary('cp-1');
        const before = await amounts(versionId);

        const error = await refusalOf(f.plans.refreshComposition(f.ctx, versionId));
        expect(error.extensions).toMatchObject({
            total: 1,
            dropped: [
                {
                    kind: 'partner',
                    subjectId: await f.partnerUuid(1),
                    metric: 'turnover',
                    amount: 500,
                },
            ],
        });
        expect(await amounts(versionId)).toEqual(before);

        await f.plans.refreshComposition(f.ctx, versionId, error.extensions.confirmation as string);
        expect((await amounts(versionId)).map(l => l.kind)).toEqual([
            'department',
            'head',
            'manager',
        ]);
    });

    it('names the manager and partner lines when nobody is assigned', async () => {
        const { versionId } = await f.createPlan();
        await setAmount(versionId, 'manager', 900);
        await setAmount(versionId, 'partner', 500);
        await unassign();
        const error = await refusalOf(f.plans.refreshComposition(f.ctx, versionId));
        expect(error.dropped.map(l => l.kind).sort()).toEqual(['manager', 'partner']);
    });

    it('refuses a confirmation given for a smaller loss', async () => {
        const { versionId } = await f.createPlan();
        await setAmount(versionId, 'partner', 500);
        await unassign();
        const first = await refusalOf(f.plans.refreshComposition(f.ctx, versionId));
        await setAmount(versionId, 'manager', 900);
        await expect(
            f.plans.refreshComposition(f.ctx, versionId, first.extensions.confirmation as string),
        ).rejects.toMatchObject(refused);
        expect(await amounts(versionId)).toHaveLength(4);
    });

    it('needs no confirmation when the leaving lines are empty', async () => {
        const { versionId } = await f.createPlan();
        await unassign();
        await f.plans.refreshComposition(f.ctx, versionId);
        expect(await amounts(versionId)).toHaveLength(2);
    });

    it('waits for an amount being written under the plan lock and then guards it', async () => {
        const { planId, versionId } = await f.createPlan();
        await unassign();
        let refresh: Promise<unknown> | undefined;
        let settled = false;
        await withAggregateLock(f.connection, f.ctx, planLockKey(planId), async txCtx => {
            await setAmount(versionId, 'partner', 500, txCtx);
            refresh = f.plans.refreshComposition(f.ctx, versionId).finally(() => (settled = true));
            refresh.catch(() => undefined);
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(settled).toBe(false);
        });
        await expect(refresh).rejects.toMatchObject(refused);
        expect(await amounts(versionId)).toHaveLength(4);
    });
});

describe('a kept partner line outside the members', () => {
    // cp-2 stays in the product territory only; its line sits below a sub-department, which a retake keeps.
    async function planWithKeptLine(): Promise<{ planId: number; versionId: number }> {
        await f.addMember(2);
        await leavePrimary('cp-2');
        const plan = await f.createPlan();
        let [{ id: parent }] = await f.dataSource.query(
            `SELECT "id" FROM "sales_plan_line" WHERE "versionId" = $1 AND "kind" = 'department'`,
            [plan.versionId],
        );
        for (const [kind, subject] of [
            ['department', 'dept-2'],
            ['head', 'erp-5'],
            ['manager', 'erp-6'],
            ['partner', await f.partnerUuid(2)],
        ]) {
            [{ id: parent }] = await f.dataSource.query(
                `INSERT INTO "sales_plan_line" ("versionId", "parentLineId", "kind", "subjectId", "metric", "targetAmount", "amount")
                 VALUES ($1, $2, $3, $4, 'turnover', 0, 0) RETURNING "id"`,
                [plan.versionId, parent, kind, subject],
            );
        }
        return plan;
    }
    const split = (versionId: number): Promise<string[]> => frozenPairs(f, versionId);
    const both = ['cp-1:p-bolt', 'cp-2:p-bolt'];

    it('gets its ranges frozen by a refresh and the submit then passes', async () => {
        const { versionId } = await planWithKeptLine();
        await f.plans.refreshComposition(f.ctx, versionId);
        expect(await split(versionId)).toEqual(both);
        await expect(f.submit(versionId)).resolves.toEqual(expect.any(Number));
    });

    it('keeps its ranges in a revision', async () => {
        const { planId, versionId } = await planWithKeptLine();
        await f.dataSource.query(
            `UPDATE "sales_plan_version" SET "status" = 'returned' WHERE "id" = $1`,
            [versionId],
        );
        const next = await f.plans.revise(f.ctx, planId, null, '7');
        expect(await split(next.id as number)).toEqual(both);
    });

    it('is not refused when its ranges were backfilled', async () => {
        const { versionId } = await planWithKeptLine();
        await f.dataSource.query(
            `INSERT INTO "sales_plan_version_range" ("versionId", "partnerUuid", "productErpId", "productTerritoryId", "validFrom", "validTo")
             SELECT $1, "partnerUuid", "productErpId", "productTerritoryId", "validFrom", "validTo"
               FROM (SELECT pt."uuid" AS "partnerUuid", p."customFieldsExternalid" AS "productErpId", cp."territoryId" AS "productTerritoryId", cp."validFrom", cp."validTo"
                       FROM "territory_counterparty_product" cp
                       JOIN "counterparty" c ON c."id" = cp."counterpartyId"
                       JOIN "partner_counterparty" pc ON pc."counterpartyId" = c."id"
                       JOIN "partner" pt ON pt."id" = pc."partnerId"
                       JOIN "product" p ON p."id" = cp."productId"
                      WHERE c."erpId" = 'cp-2' AND cp."territoryId" <> $2) s`,
            [versionId, f.primary],
        );
        await expect(f.submit(versionId)).resolves.toEqual(expect.any(Number));
    });
});

describe('refresh and the stored reserve', () => {
    const reserve = (versionId: number, kind: string, amount: number): Promise<unknown> =>
        f.dataSource.query(
            `INSERT INTO "sales_plan_allocation" ("uuid", "versionId", "parentLineId", "method", "reserveAmount")
             SELECT gen_random_uuid(), "versionId", "id", 'manual', $3 FROM "sales_plan_line" WHERE "versionId" = $1 AND "kind" = $2`,
            [versionId, kind, amount],
        );
    const reserves = (): Promise<Array<{ kind: string; reserveAmount: string }>> =>
        f.dataSource.query(
            `SELECT l."kind", a."reserveAmount" FROM "sales_plan_allocation" a
             JOIN "sales_plan_line" l ON l."id" = a."parentLineId" ORDER BY l."id"`,
        );

    it('follows the rewritten lines and goes only with its line', async () => {
        const { versionId } = await f.createPlan();
        await reserve(versionId, 'head', 10);
        await reserve(versionId, 'manager', 40);

        await f.plans.refreshComposition(f.ctx, versionId);
        expect(await reserves()).toEqual([
            { kind: 'head', reserveAmount: '10' },
            { kind: 'manager', reserveAmount: '40' },
        ]);

        await unassign();
        await f.plans.refreshComposition(f.ctx, versionId);
        expect(await reserves()).toEqual([{ kind: 'head', reserveAmount: '10' }]);
    });
});
