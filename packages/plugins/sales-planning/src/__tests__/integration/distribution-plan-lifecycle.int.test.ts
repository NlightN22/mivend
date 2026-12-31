import { describe, expect, it } from 'vitest';
import { EntityNotFoundError } from '@vendure/core';

import { ctx, enqueued, f, useDistributionFixture } from './distribution-plan-fixture';
import { count, createDistributionPlan, lineIdOf, versionOf } from './distribution-plan-kit';
import { director, head } from './distribution-plan-scopes';
import { SalesPlanPartDecisionService } from '../../sales-plan-part-decision.service';

useDistributionFixture();

describe('a distribution plan and approval', () => {
    const submittedPlan = async () => {
        const planId = await createDistributionPlan();
        const versionId = await versionOf(planId);
        await f.write.submit(ctx, versionId);
        const [part] = await f.parts.list(ctx, versionId, true);
        return { planId, versionId, part };
    };

    it('sends the whole plan up as one part, once, and locks every line', async () => {
        const { versionId, part } = await submittedPlan();
        const second = await lineIdOf('2:brand-a', versionId);
        expect(await f.parts.submit(ctx, second)).toBe(Number(part.id));
        expect(await count('sales_plan_part')).toBe(1);
        expect(enqueued).toEqual([Number(part.id)]);
        expect(part).toMatchObject({ kind: 'distribution', status: 'submitted', anchorName: null });
        await expect(
            f.writer.updateLines(ctx, versionId, [
                { lineId: String(second), amount: 9, targetAmount: 9 },
            ]),
        ).rejects.toThrow();
    });

    it('makes the version effective when the part is approved', async () => {
        const { planId, versionId, part } = await submittedPlan();
        const decisions = new SalesPlanPartDecisionService(f.connection, f.lifecycle);
        await decisions.applyDecision(ctx, {
            partId: Number(part.id),
            revision: part.revision,
            outcome: 'approved',
            comment: null,
            decidedBy: 'approver',
        });
        expect(await f.read.plan(ctx, planId, true)).toMatchObject({
            effectiveVersionId: String(versionId),
        });
    });

    it('refuses a head of a territory and an empty plan', async () => {
        const planId = await createDistributionPlan();
        const versionId = await versionOf(planId);
        f.scope = head(['1', '2']);
        await expect(f.write.submit(ctx, versionId)).rejects.toThrow(EntityNotFoundError);
        f.scope = director();
        const empty = await createDistributionPlan({
            periodStart: new Date('2026-02-01'),
            periodEnd: new Date('2026-02-28'),
            distributionLines: [],
        });
        await expect(f.write.submit(ctx, await versionOf(empty))).rejects.toThrow(
            'An empty plan cannot be submitted',
        );
        expect(enqueued).toEqual([]);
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
        expect(results.flatMap(r => (r.status === 'rejected' ? [String(r.reason)] : []))).toEqual(
            [],
        );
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
