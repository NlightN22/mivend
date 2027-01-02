import { describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import { SalesPlanCancellationDecisionService } from '../../sales-plan-cancellation-decision.service';
import { departmentPlan } from './department-plan-fixture';
import { person } from './company-plan-scopes';
import {
    createCompanyPlan,
    ctx,
    company,
    enqueued,
    f,
    lineIdOf,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';

useCompanyFixture();

const partRows = (): Promise<Array<{ id: number; kind: string; status: string }>> =>
    f.dataSource.query('SELECT id, kind, status FROM sales_plan_part ORDER BY id');
const approve = async (partId: number): Promise<unknown> =>
    f.decisions.applyDecision(ctx, {
        partId,
        revision: 1,
        outcome: 'approved',
        comment: null,
        decidedBy: 'external approvals',
    });

describe('approval of a company plan', () => {
    const twoKpis = async (): Promise<number> => {
        await f.dataSource.query(
            `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('gross-profit', 'Gross profit', true, 1, 'gross-profit')`,
        );
        return createCompanyPlan({
            kpiCodes: ['turnover', 'gross-profit'],
            companyLines: [
                company('org-1', 1000),
                company('org-1', 100, 'gross-profit'),
                company('org-2', 500),
            ],
        });
    };

    it('submits one part per company and approves the version when every company is approved', async () => {
        const planId = await twoKpis();
        const versionId = await versionOf(planId);
        await f.write.submit(ctx, versionId);
        const parts = await partRows();
        expect(parts.map(p => [p.kind, p.status])).toEqual([
            ['company', 'submitted'],
            ['company', 'submitted'],
        ]);
        expect(enqueued).toEqual(parts.map(p => p.id));
        const listed = await f.parts.list(ctx, versionId, true);
        expect(listed.map(p => [p.status, p.topLevel])).toEqual([
            ['submitted', true],
            ['submitted', true],
        ]);
        // A second whole-plan submit is the same requests, not new ones.
        await f.write.submit(ctx, versionId);
        expect(enqueued).toHaveLength(2);
        // Any KPI line of the company answers with the company's part, and all of them are locked.
        const second = await f.dataSource.query(
            `SELECT id FROM sales_plan_line WHERE "subjectId" = 'org-1' ORDER BY id DESC LIMIT 1`,
        );
        await f.parts.submit(ctx, Number(second[0].id));
        expect(await partRows()).toHaveLength(2);
        expect((await f.parts.partOf(ctx, Number(second[0].id))).status).toBe('submitted');
        await expect(
            f.writer.updateLines(ctx, versionId, [{ lineId: String(second[0].id), amount: 1 }]),
        ).rejects.toThrow();
        await approve(parts[0].id);
        const status = async (): Promise<string> =>
            (
                await f.dataSource.query('SELECT status FROM sales_plan_version WHERE id = $1', [
                    versionId,
                ])
            )[0].status;
        expect(await status()).toBe('draft');
        await approve(parts[1].id);
        expect(await status()).toBe('approved');
    });

    it('sends only the returned company again when another one is approved', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await f.write.submit(ctx, versionId);
        const [first, second] = await partRows();
        await approve(first.id);
        await f.decisions.applyDecision(ctx, {
            partId: second.id,
            revision: 1,
            outcome: 'returned',
            comment: 'Too low',
            decidedBy: 'external approvals',
        });
        await f.write.submit(ctx, versionId);
        expect((await partRows()).map(p => p.status)).toEqual(['approved', 'submitted']);
        expect(enqueued).toEqual([first.id, second.id, second.id]);
    });

    it('asks to cancel an effective company plan', async () => {
        const planId = await createCompanyPlan({
            periodEnd: new Date('2099-12-31'),
            periodStart: new Date('2099-12-01'),
        });
        const versionId = await versionOf(planId);
        await f.dataSource.query(
            `UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`,
            [versionId],
        );
        await f.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [versionId]);
        expect(await f.cancellations.state(ctx, planId, true)).toMatchObject({ canCancel: true });
        await f.cancellations.request(ctx, planId, 'Wrong month');
        expect(await f.dataSource.query('SELECT 1 FROM sales_plan_cancellation')).toHaveLength(1);
    });

    describe('a plan whose period is over', () => {
        const endedPlan = async (): Promise<number> => {
            const planId = await createCompanyPlan();
            const versionId = await versionOf(planId);
            await f.dataSource.query(
                `UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`,
                [versionId],
            );
            await f.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [
                versionId,
            ]);
            return planId;
        };

        it('is cancelled by the company-wide scope, with the reason stored, and frees its month', async () => {
            const planId = await endedPlan();
            expect(await f.cancellations.state(ctx, planId, true)).toMatchObject({
                canCancel: true,
                periodEnded: true,
            });
            const asked = await f.cancellations.request(ctx, planId, 'Created by mistake');
            expect(asked.reason).toBe('Created by mistake');
            await new SalesPlanCancellationDecisionService(
                createTestConnection(f.dataSource),
            ).applyDecision(ctx, {
                cancellationId: Number(asked.id),
                revision: 1,
                outcome: 'approved',
                comment: null,
                decidedBy: 'approver',
                auto: true,
            });
            const [plan] = await f.dataSource.query(
                'SELECT closed, "effectiveVersionId" FROM sales_plan WHERE id = $1',
                [planId],
            );
            expect(plan).toEqual({ closed: true, effectiveVersionId: null });
            expect(await createCompanyPlan()).not.toBe(planId);
        });

        it('is refused to the owner of a department plan without the company-wide scope, with a reason', async () => {
            const versionId = await departmentPlan('dep-1', 100);
            await f.dataSource.query(
                `UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`,
                [versionId],
            );
            const [{ planId }] = await f.dataSource.query(
                'SELECT "planId" FROM sales_plan_version WHERE id = $1',
                [versionId],
            );
            await f.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [
                versionId,
            ]);
            f.scope = person('team', '1', 'head-1', { 'mgr-1': '9' });
            expect(await f.cancellations.state(ctx, planId, true)).toMatchObject({
                canCancel: false,
                blockedReason: 'PLAN_CANCEL_ENDED_DIRECTOR_ONLY',
            });
            await expect(f.cancellations.request(ctx, planId, 'Too late')).rejects.toThrow(
                /company-wide scope/,
            );
            expect(await f.dataSource.query('SELECT 1 FROM sales_plan_cancellation')).toHaveLength(
                0,
            );
        });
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
        expect(enqueued).toEqual([]);
    });
});
