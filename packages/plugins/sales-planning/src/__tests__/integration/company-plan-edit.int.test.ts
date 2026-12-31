import { describe, expect, it } from 'vitest';

import type { LineDraft } from '../../line-tree';
import {
    createCompanyPlan,
    ctx,
    f,
    lineIdOf,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';
import { headTeam, manager, person } from './company-plan-scopes';

useCompanyFixture();

describe('editing a company plan', () => {
    it('saves the lines, edits amounts and refuses department lines and inactive companies', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        const draft = (key: string, kind: LineDraft['kind'], amount: number): LineDraft => ({
            key,
            parentKey: null,
            kind,
            subjectId: key,
            metric: 'turnover',
            targetAmount: amount,
            proposalAmount: null,
            amount,
        });
        await expect(
            f.write.saveLines(ctx, versionId, [draft('dept-1', 'department', 1)]),
        ).rejects.toThrow(/company lines only/);
        await expect(
            f.write.saveLines(ctx, versionId, [draft('org-off', 'company', 1)]),
        ).rejects.toThrow(/org-off/);
        await expect(
            f.write.saveLines(ctx, versionId, [
                draft('all-companies', 'company', 5),
                draft('org-2', 'company', 1),
            ]),
        ).rejects.toThrow(/all companies/);
        await f.write.saveLines(ctx, versionId, [draft('org-2', 'company', 700)]);
        await f.writer.updateLines(ctx, versionId, [
            { lineId: String(await lineIdOf('org-2')), amount: 800 },
        ]);
        expect(await f.dataSource.query(`SELECT "subjectId", amount FROM sales_plan_line`)).toEqual(
            [{ subjectId: 'org-2', amount: '800' }],
        );
    });

    it('serializes two writers on the same company line under the plan lock', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        const lineId = String(await lineIdOf('org-1'));
        const results = await Promise.allSettled([
            f.writer.updateLines(ctx, versionId, [{ lineId, amount: 111 }]),
            f.writer.updateLines(ctx, versionId, [{ lineId, amount: 222 }]),
            f.writer.propose(ctx, versionId, [{ lineId, proposalAmount: 333 }]),
        ]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const [line] = await f.dataSource.query(
            `SELECT amount, "proposalAmount" FROM sales_plan_line WHERE id = $1`,
            [lineId],
        );
        expect([111, 222]).toContain(Number(line.amount));
        expect(Number(line.proposalAmount)).toBe(333);
    });

    it('serializes two whole-plan saves: never a repeated company line', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        const save = (amount: number): Promise<unknown> =>
            f.write.saveLines(ctx, versionId, [
                {
                    key: 'org-1',
                    kind: 'company',
                    subjectId: 'org-1',
                    metric: 'turnover',
                    targetAmount: amount,
                    amount,
                },
                {
                    key: 'org-2',
                    kind: 'company',
                    subjectId: 'org-2',
                    metric: 'turnover',
                    targetAmount: amount,
                    amount,
                },
            ]);
        const results = await Promise.allSettled([save(1), save(2), save(3)]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const rows = await f.dataSource.query(
            `SELECT "subjectId", amount FROM sales_plan_line ORDER BY id`,
        );
        expect(rows).toHaveLength(2);
        expect(new Set(rows.map((r: { amount: string }) => r.amount)).size).toBe(1);
    });
});

describe('who sees a company plan', () => {
    it('shows it to the company-wide f.scope only, in the list, the card and the lines', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        expect((await f.read.list(ctx, {}, true)).totalItems).toBe(1);
        for (const other of [headTeam(), manager(), person('team', '1', 'director')]) {
            f.scope = other;
            expect((await f.read.list(ctx, {}, true)).totalItems).toBe(0);
            expect(await f.read.plan(ctx, planId, true)).toBeNull();
            expect(await f.linesService.lines(ctx, versionId, 'turnover', null, {}, true)).toEqual(
                [],
            );
            await expect(
                f.writer.updateLines(ctx, versionId, [
                    { lineId: String(await lineIdOf('org-1')), amount: 1 },
                ]),
            ).rejects.toThrow();
            await expect(f.parts.submit(ctx, await lineIdOf('org-1'))).rejects.toThrow();
        }
    });

    it('offers the active companies to the company-wide f.scope and nobody else', async () => {
        expect(await f.subjects.options(ctx, 'company', null, null)).toEqual([
            { subjectId: 'org-1', name: 'Alpha' },
            { subjectId: 'org-2', name: 'Beta' },
        ]);
        expect(await f.subjects.options(ctx, 'company', 'bet', null)).toEqual([
            { subjectId: 'org-2', name: 'Beta' },
        ]);
        f.scope = headTeam();
        expect(await f.subjects.options(ctx, 'company', null, null)).toEqual([]);
    });
});
