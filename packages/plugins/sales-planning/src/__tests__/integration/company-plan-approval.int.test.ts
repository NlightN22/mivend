import { describe, expect, it } from 'vitest';

import {
    createCompanyPlan,
    ctx,
    enqueued,
    f,
    lineIdOf,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';

useCompanyFixture();

describe('approval of a company plan is closed until the approvals contract has a company scope', () => {
    const noRequest = async (): Promise<void> => {
        expect(enqueued).toEqual([]);
        expect(await f.dataSource.query('SELECT 1 FROM sales_plan_part')).toHaveLength(0);
    };

    it('refuses to submit a company line or the whole plan and stores nothing', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await expect(f.parts.submit(ctx, await lineIdOf('org-1'))).rejects.toThrow(
            /COMPANY_PLAN_APPROVAL_NOT_AVAILABLE/,
        );
        await expect(f.write.submit(ctx, versionId)).rejects.toThrow(
            /COMPANY_PLAN_APPROVAL_NOT_AVAILABLE/,
        );
        await noRequest();
        const listed = await f.parts.list(ctx, versionId, true);
        expect(listed.map(p => [p.kind, p.canSubmit, p.blockedReason])).toEqual([
            ['company', false, 'COMPANY_PLAN_APPROVAL_NOT_AVAILABLE'],
            ['company', false, 'COMPANY_PLAN_APPROVAL_NOT_AVAILABLE'],
        ]);
    });

    it('still allows the draft to be f.read and edited, and an approved version to be revised', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await f.writer.updateLines(ctx, versionId, [
            { lineId: String(await lineIdOf('org-1')), amount: 900 },
        ]);
        await f.dataSource.query(
            `UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`,
            [versionId],
        );
        await f.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [versionId]);
        const revised = await f.write.revise(ctx, planId, 'The month moved');
        expect(revised.versionNumber).toBe(2);
        expect(
            await f.dataSource.query(
                `SELECT "subjectId", amount FROM sales_plan_line WHERE "versionId" = $1 ORDER BY "subjectId"`,
                [Number(revised.id)],
            ),
        ).toEqual([
            { subjectId: 'org-1', amount: '900' },
            { subjectId: 'org-2', amount: '500' },
        ]);
        await noRequest();
    });

    it('refuses to cancel an effective company plan and writes no cancellation', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await f.dataSource.query(
            `UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`,
            [versionId],
        );
        await f.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [versionId]);
        expect(await f.cancellations.state(ctx, planId, true)).toMatchObject({ canCancel: false });
        await expect(f.cancellations.request(ctx, planId, 'Wrong month')).rejects.toThrow(
            /revised, not cancelled/,
        );
        expect(await f.dataSource.query('SELECT 1 FROM sales_plan_cancellation')).toHaveLength(0);
    });
});
