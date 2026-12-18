import { describe, expect, it } from 'vitest';

import { createCompanyPlan, ctx, f, useCompanyFixture, versionOf } from './company-plan-fixture';

useCompanyFixture();

// Real Postgres: ADR-004, a plan keeps the composition policy it froze when a later change of the model must not rewrite it.
const setModelPolicy = (policy: string): Promise<unknown> =>
    f.dataSource.query('UPDATE planning_model SET "compositionPolicy" = $1 WHERE id = $2', [
        policy,
        f.financialId,
    ]);
const frozenOf = async (versionId: number): Promise<Record<string, unknown>> =>
    (
        await f.dataSource.query('SELECT snapshot FROM sales_plan_version WHERE id = $1', [
            versionId,
        ])
    )[0].snapshot.composition;
const amountsOf = (versionId: number): Promise<unknown[]> =>
    f.dataSource.query(
        'SELECT "subjectId", amount FROM sales_plan_line WHERE "versionId" = $1 ORDER BY "subjectId"',
        [versionId],
    );

describe('the composition policy a plan froze', () => {
    it('stays on the plan and its revision when the model policy changes, and a new plan takes the new one', async () => {
        await setModelPolicy('FIXED');
        const planId = await createCompanyPlan();
        const first = await versionOf(planId);
        const before = await frozenOf(first);
        expect(before).toMatchObject({ policy: 'FIXED', kpiVersions: { turnover: 1 } });

        await setModelPolicy('HYBRID');
        expect((await f.read.plan(ctx, planId, true))?.compositionPolicy).toBe('FIXED');
        expect(await frozenOf(first)).toEqual(before);

        await f.dataSource.query(
            `UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`,
            [first],
        );
        await f.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [first]);
        const revised = await f.write.revise(ctx, planId, 'The month moved');
        expect(await frozenOf(Number(revised.id))).toEqual(before);
        expect(await amountsOf(Number(revised.id))).toEqual(await amountsOf(first));

        const later = await createCompanyPlan({
            periodStart: new Date('2027-01-01'),
            periodEnd: new Date('2027-01-31'),
        });
        expect(await frozenOf(await versionOf(later))).toMatchObject({ policy: 'HYBRID' });
        expect((await f.read.plan(ctx, later, true))?.compositionPolicy).toBe('HYBRID');
        expect((await f.read.plan(ctx, planId, true))?.compositionPolicy).toBe('FIXED');
    });
});
