import { describe, expect, it } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';

import {
    company,
    createCompanyPlan,
    ctx,
    f,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';
import { ALL_COMPANIES } from '../../company-plan-rules';
import { headTeam } from './company-plan-scopes';

useCompanyFixture();

describe('creating a company plan', () => {
    it('stores a line for all companies without a directory entry and refuses mixing it with one company', async () => {
        const planId = await createCompanyPlan({ companyLines: [company(ALL_COMPANIES, 900)] });
        const lines = await f.linesService.lines(
            ctx,
            await versionOf(planId),
            'turnover',
            null,
            {},
            true,
        );
        expect(lines.map(l => [l.kind, l.subjectId, l.amount])).toEqual([
            ['company', ALL_COMPANIES, 900],
        ]);
        await expect(
            createCompanyPlan({ companyLines: [company(ALL_COMPANIES, 1), company('org-1', 1)] }),
        ).rejects.toThrow(/all companies/);
    });

    it('stores company lines under a plan without a department, on the financial model', async () => {
        const planId = await createCompanyPlan();
        const [plan] = await f.dataSource.query(
            'SELECT "departmentErpId", "modelId", "territoryId" FROM sales_plan WHERE id = $1',
            [planId],
        );
        expect(plan).toEqual({ departmentErpId: null, modelId: f.financialId, territoryId: null });
        const versionId = await versionOf(planId);
        const lines = await f.linesService.lines(ctx, versionId, 'turnover', null, {}, true);
        expect(
            lines.map(l => [l.kind, l.subjectId, l.subjectName, l.amount, l.targetAmount]),
        ).toEqual([
            ['company', 'org-1', 'Alpha', 1000, 1000],
            ['company', 'org-2', 'Beta', 500, 500],
        ]);
        const dto = await f.read.plan(ctx, planId, true);
        expect(dto).toMatchObject({
            departmentErpId: null,
            modelKindCode: 'financial',
            modelGranularity: 'month',
        });
    });

    it('refuses an unknown or inactive company, an unfrozen KPI and a repeated company', async () => {
        await expect(createCompanyPlan({ companyLines: [company('org-x', 1)] })).rejects.toThrow(
            /Unknown or inactive company org-x/,
        );
        await expect(createCompanyPlan({ companyLines: [company('org-off', 1)] })).rejects.toThrow(
            /org-off/,
        );
        await expect(
            createCompanyPlan({ companyLines: [company('org-1', 1, 'margin')] }),
        ).rejects.toThrow();
        await expect(
            createCompanyPlan({ companyLines: [company('org-1', 1), company('org-1', 2)] }),
        ).rejects.toThrow(/repeats a sibling/);
        expect(
            Number((await f.dataSource.query('SELECT COUNT(*) AS n FROM sales_plan'))[0].n),
        ).toBe(0);
    });

    it('refuses a period that is not one month, a department and a caller below the company-wide scope', async () => {
        await expect(createCompanyPlan({ periodEnd: new Date('2027-01-31') })).rejects.toThrow(
            /exactly one calendar month/,
        );
        await expect(createCompanyPlan({ departmentErpId: 'dept-1' })).rejects.toThrow(
            UserInputError,
        );
        f.scope = headTeam();
        await expect(createCompanyPlan()).rejects.toThrow(ForbiddenError);
    });

    it('allows one plan per model and month: the second is refused, even when two arrive together', async () => {
        const results = await Promise.allSettled([createCompanyPlan(), createCompanyPlan()]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(failed.reason.message).toMatch(/already has a plan for this month/);
        expect(
            await createCompanyPlan({
                periodStart: new Date('2027-01-01'),
                periodEnd: new Date('2027-01-31'),
            }),
        ).toBeGreaterThan(0);
    });

    it('lets a month be planned again once its plan was withdrawn, and keeps refusing a second live plan', async () => {
        const first = await createCompanyPlan();
        await f.lifecycle.cancelDraft(ctx, await versionOf(first));
        const second = await createCompanyPlan();
        expect(second).not.toBe(first);
        await expect(createCompanyPlan()).rejects.toThrow(/already has a plan for this month/);
        const closed = await f.dataSource.query('SELECT id, closed FROM sales_plan ORDER BY id');
        expect(closed.map((r: { closed: boolean }) => r.closed)).toEqual([true, false]);
    });

    it('refuses to revive a withdrawn plan beside the live plan of the month', async () => {
        const first = await createCompanyPlan();
        await f.lifecycle.cancelDraft(ctx, await versionOf(first));
        await createCompanyPlan();
        await expect(f.plans.revise(ctx, first, null, '1')).rejects.toThrow(
            /already has a plan for this month/,
        );
    });

    it('gives exactly one live plan when a withdrawn month is created twice at once', async () => {
        await f.lifecycle.cancelDraft(ctx, await versionOf(await createCompanyPlan()));
        const results = await Promise.allSettled([createCompanyPlan(), createCompanyPlan()]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const [{ live }] = await f.dataSource.query(
            'SELECT count(*)::int AS live FROM sales_plan WHERE closed = false',
        );
        expect(live).toBe(1);
    });

    it('refuses a duplicate company line in one version at the database too', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await expect(
            f.dataSource.query(
                `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount) VALUES ($1, 'company', 'org-1', 'turnover', 1, 1)`,
                [versionId],
            ),
        ).rejects.toMatchObject({ code: '23505' });
    });
});
