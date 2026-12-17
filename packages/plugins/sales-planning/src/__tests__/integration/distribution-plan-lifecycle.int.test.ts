import { describe, expect, it } from 'vitest';

import { ctx, enqueued, f, useDistributionFixture } from './distribution-plan-fixture';
import { count, createDistributionPlan, lineIdOf, versionOf } from './distribution-plan-kit';

useDistributionFixture();

describe('a distribution plan and approval', () => {
    it('refuses every way of sending it to approval and sends nothing', async () => {
        const planId = await createDistributionPlan();
        const versionId = await versionOf(planId);
        const anchor = await lineIdOf('1:brand-a', versionId);
        const refused = /DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE/;
        await expect(f.write.submit(ctx, versionId)).rejects.toThrow(refused);
        await expect(f.parts.submit(ctx, anchor)).rejects.toThrow(refused);
        expect(enqueued).toEqual([]);
        expect(await count('sales_plan_part')).toBe(0);
        expect(
            (
                await f.dataSource.query('SELECT status FROM sales_plan_version WHERE id = $1', [
                    versionId,
                ])
            )[0].status,
        ).toBe('draft');
        expect(await f.parts.list(ctx, versionId, true)).toEqual([]);
        expect(await f.read.plan(ctx, planId, true)).toMatchObject({
            effectiveVersionId: null,
            canRevise: false,
        });
    });

    it('refuses to submit an empty distribution plan with the same typed reason', async () => {
        const planId = await createDistributionPlan({ distributionLines: [] });
        await expect(f.write.submit(ctx, await versionOf(planId))).rejects.toThrow(
            /DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE/,
        );
    });

    it('serializes two writers of one line under the plan lock and keeps one row', async () => {
        const planId = await createDistributionPlan();
        const versionId = await versionOf(planId);
        const lineId = String(await lineIdOf('1:brand-a', versionId));
        const results = await Promise.allSettled(
            [11, 22, 33, 44].map(amount =>
                f.writer.updateLines(ctx, versionId, [{ lineId, amount, targetAmount: amount }]),
            ),
        );
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const rows = await f.dataSource.query(
            `SELECT amount, "targetAmount" FROM sales_plan_line WHERE "versionId" = $1 AND "subjectId" = '1:brand-a'`,
            [versionId],
        );
        expect(rows).toHaveLength(1);
        expect([11, 22, 33, 44]).toContain(Number(rows[0].amount));
        expect(Number(rows[0].targetAmount)).toBe(Number(rows[0].amount));
        expect(await count('sales_plan_line')).toBe(2);
    });

    it('revises a closed draft into a new draft with the same lines; an approved version cannot exist', async () => {
        const planId = await createDistributionPlan();
        const first = await versionOf(planId);
        await f.write.cancelDraft(ctx, first);
        const revised = await f.write.revise(ctx, planId, null);
        expect(revised.versionNumber).toBe(2);
        expect(
            (
                await f.dataSource.query(
                    `SELECT "subjectId", amount FROM sales_plan_line WHERE "versionId" = $1 ORDER BY id`,
                    [Number(revised.id)],
                )
            ).map((row: { subjectId: string; amount: string }) => [
                row.subjectId,
                Number(row.amount),
            ]),
        ).toEqual([
            ['1:brand-a', 5],
            ['2:brand-a', 3],
        ]);
        expect(await count('sales_plan_line')).toBe(4);
        expect(
            Number(
                (
                    await f.dataSource.query(
                        `SELECT COUNT(*) AS n FROM sales_plan_version WHERE status = 'approved'`,
                    )
                )[0].n,
            ),
        ).toBe(0);
    });
});
