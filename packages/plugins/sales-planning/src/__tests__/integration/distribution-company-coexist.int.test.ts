import { describe, expect, it } from 'vitest';

import { ctx, f, useDistributionFixture } from './distribution-plan-fixture';
import { NORTH, createDistributionPlan, versionOf } from './distribution-plan-kit';
import { director, head, manager } from './distribution-plan-scopes';

useDistributionFixture();

const createCompanyPlan = (): Promise<number> =>
    f.write.create(ctx, {
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-01-31'),
        modelId: String(f.financialId),
        basis: 'orders',
        kpiCodes: ['turnover'],
        companyLines: [{ companyErpId: 'org-1', metric: 'turnover', amount: 1000 }],
    });

const linesOf = async (planId: number, metric: string): Promise<string[]> =>
    (await f.linesService.lines(ctx, await versionOf(planId), metric, null, {}, true)).map(
        line => `${line.kind}:${line.subjectId}`,
    );

describe('a company plan and a distribution plan of the same month', () => {
    it('coexist, both without a department, each of its own model kind', async () => {
        const companyId = await createCompanyPlan();
        const distributionId = await createDistributionPlan();
        const rows = await f.dataSource.query(
            `SELECT p.id, p."departmentErpId", k.code FROM sales_plan p JOIN planning_model m ON m.id = p."modelId"
               JOIN planning_model_kind k ON k.id = m."kindId" ORDER BY p.id`,
        );
        expect(rows).toEqual([
            { id: companyId, departmentErpId: null, code: 'financial' },
            { id: distributionId, departmentErpId: null, code: 'distribution' },
        ]);
    });

    it('shows the company-wide scope both plans and a head or manager the distribution plan only', async () => {
        const companyId = await createCompanyPlan();
        const distributionId = await createDistributionPlan();
        const listed = async (): Promise<number[]> =>
            (await f.read.list(ctx, null, true)).items.map(plan => Number(plan.id)).sort();
        expect(await listed()).toEqual([companyId, distributionId]);
        expect(await linesOf(companyId, 'turnover')).toEqual(['company:org-1']);
        for (const scope of [head([NORTH]), manager([NORTH])]) {
            f.scope = scope;
            expect(await listed()).toEqual([distributionId]);
            expect(await f.read.plan(ctx, companyId, true)).toBeNull();
            expect(await f.read.plan(ctx, distributionId, true)).not.toBeNull();
            expect(await linesOf(companyId, 'turnover')).toEqual([]);
            expect(await linesOf(distributionId, 'partners')).toEqual(['distribution:1:brand-a']);
        }
        f.scope = director();
        expect(await listed()).toEqual([companyId, distributionId]);
    });

    it('keeps each kind of plan to its own kind of lines', async () => {
        const companyId = await createCompanyPlan();
        const distributionId = await createDistributionPlan();
        type LineInput = Parameters<typeof f.write.saveLines>[2][number];
        const line = (kind: string, subjectId: string, metric: string): LineInput => ({
            key: 'a',
            kind: kind as 'company',
            subjectId,
            metric,
            targetAmount: 1,
            amount: 1,
        });
        await expect(
            f.write.saveLines(ctx, await versionOf(companyId), [
                line('distribution', '1:brand-a', 'partners'),
            ]),
        ).rejects.toThrow(/Distribution lines belong to a distribution plan/);
        await expect(
            f.write.saveLines(ctx, await versionOf(distributionId), [
                line('company', 'org-1', 'turnover'),
            ]),
        ).rejects.toThrow(/Company lines belong|distribution lines only/);
    });
});
