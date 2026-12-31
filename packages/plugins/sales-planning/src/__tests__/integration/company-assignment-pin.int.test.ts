import { describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import { CompanyAssignmentService } from '../../assignment/company-assignment.service';
import {
    company,
    createCompanyPlan,
    ctx,
    f,
    lineIdOf,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';
import { approveAll, departmentPlan } from './department-plan-fixture';
import { director } from './company-plan-scopes';
import { territory } from './company-assignment-kit';

useCompanyFixture();

const assign = async (territoryId: number, amount: number | null): Promise<void> => {
    f.scope = director();
    const versionId = await versionOf(
        await createCompanyPlan({ companyLines: [company('all-companies', 1000)] }),
    );
    const svc = new CompanyAssignmentService(createTestConnection(f.dataSource), {
        resolve: async () => f.scope,
    } as never);
    if (amount !== null)
        await svc.replace(ctx, versionId, [{ territoryId, metric: 'turnover', amount }]);
    await f.write.submit(ctx, versionId);
    await approveAll(versionId);
};

const amounts = async (versionId: number): Promise<Array<[string, number]>> =>
    (
        await f.dataSource.query(
            `SELECT kind, amount::float8 AS amount FROM sales_plan_line WHERE "versionId" = $1 AND kind IN ('department','head') ORDER BY kind`,
            [versionId],
        )
    ).map((r: { kind: string; amount: number }) => [r.kind, r.amount]);

const territoryPlan = async (territoryId: number, amount: number): Promise<number> => {
    const versionId = await departmentPlan('dept-t', amount);
    await f.dataSource.query(
        `UPDATE sales_plan SET "territoryId" = $1 WHERE "departmentErpId" = 'dept-t'`,
        [territoryId],
    );
    return versionId;
};

describe('the assigned amount is pinned in the head line of a territory plan', () => {
    it('refuses a change of the head line and sets the top lines to the assigned amount', async () => {
        const t = await territory('A', '8');
        await assign(t, 700);
        const versionId = await territoryPlan(t, 300);
        const head = await lineIdOf('head-1', versionId);
        await expect(
            f.writer.updateLines(ctx, versionId, [{ lineId: String(head), amount: 400 }]),
        ).rejects.toMatchObject({
            extensions: { code: 'PLAN_AMOUNT_PINNED' },
        });
        await f.writer.updateLines(ctx, versionId, [
            { lineId: String(await lineIdOf('partner-1', versionId)), amount: 10 },
        ]);
        expect(await amounts(versionId)).toEqual([
            ['department', 700],
            ['head', 700],
        ]);
    });

    it('leaves a plan without an assignment as it is', async () => {
        const t = await territory('B', '8');
        await assign(t, null);
        const versionId = await territoryPlan(t, 300);
        await f.writer.updateLines(ctx, versionId, [
            { lineId: String(await lineIdOf('head-1', versionId)), amount: 400 },
        ]);
        expect((await amounts(versionId))[1]).toEqual(['head', 400]);
    });
});
