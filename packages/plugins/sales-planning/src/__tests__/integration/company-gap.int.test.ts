import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { createTestConnection } from 'shared';

import { CompanyGapService } from '../../gap/company-gap.service';
import type { LineDraft } from '../../line-tree';
import type { PlanScope } from '../../sales-plan-scope.service';
import {
    company,
    createCompanyPlan,
    ctx,
    f,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';
import { director, headTeam, manager, person } from './company-plan-scopes';

useCompanyFixture();

const gap = (): CompanyGapService =>
    new CompanyGapService(createTestConnection(f.dataSource), {
        resolve: async () => f.scope,
    } as never);

const approveAll = async (versionId: number): Promise<void> => {
    const parts: Array<{ id: number }> = await f.dataSource.query(
        `SELECT id FROM sales_plan_part WHERE "versionId" = $1 AND status = 'submitted' ORDER BY id`,
        [versionId],
    );
    for (const part of parts) {
        await f.decisions.applyDecision(ctx, {
            partId: part.id,
            revision: 1,
            outcome: 'approved',
            comment: null,
            decidedBy: 'approver',
        });
    }
};

const SUBJECTS: Record<string, string> = { h: 'head-1', m: 'mgr-1', p: 'partner-1' };

// A one-line department plan: the department line and a head under it, amounts equal.
const departmentPlan = async (
    erpId: string,
    amount: number,
    start = '2026-12-01',
    end = '2026-12-31',
) => {
    f.scope = director();
    await f.dataSource.query(
        `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES ($1, $2, NULL, true) ON CONFLICT DO NOTHING`,
        [erpId, `Name ${erpId}`],
    );
    const planId = await f.write.create(ctx, {
        periodStart: new Date(start),
        periodEnd: new Date(end),
        departmentErpId: erpId,
        basis: 'orders',
        kpiCodes: ['turnover'],
    });
    const versionId = await versionOf(planId);
    const line = (key: string, parentKey: string | null, kind: LineDraft['kind']): LineDraft => ({
        key,
        parentKey,
        kind,
        subjectId: SUBJECTS[key] ?? erpId,
        metric: 'turnover',
        targetAmount: amount,
        proposalAmount: null,
        amount,
    });
    await f.write.saveLines(ctx, versionId, [
        line('top', null, 'department'),
        line('h', 'top', 'head'),
        line('m', 'h', 'manager'),
        line('p', 'm', 'partner'),
    ]);
    return versionId;
};

const approveDepartment = async (versionId: number): Promise<void> => {
    const walk: Array<[string, () => PlanScope]> = [
        ['manager', manager],
        ['head', headTeam],
        ['department', director],
    ];
    for (const [kind, who] of walk) {
        f.scope = who();
        const lineId = Number(
            (
                await f.dataSource.query(
                    `SELECT id FROM sales_plan_line WHERE "versionId" = $1 AND kind = $2`,
                    [versionId, kind],
                )
            )[0].id,
        );
        await f.parts.submit(ctx, lineId);
        await approveAll(versionId);
    }
    f.scope = director();
};

const approvedCompany = async (amount = 1000): Promise<void> => {
    const planId = await createCompanyPlan({ companyLines: [company('org-1', amount)] });
    const versionId = await versionOf(planId);
    await f.write.submit(ctx, versionId);
    await approveAll(versionId);
};

describe('the company plan against the plans of the departments', () => {
    it('shows what the departments distribute, where, and what is left', async () => {
        await approvedCompany(1000);
        await approveDepartment(await departmentPlan('dept-1', 600));
        await approveDepartment(await departmentPlan('dept-2', 250));
        const result = await gap().read(ctx, '2026-12');
        expect(result.companyPlanNumber).not.toBeNull();
        expect(result.kpis).toHaveLength(1);
        const [kpi] = result.kpis;
        expect([kpi.companyAmount, kpi.departmentsAmount, kpi.gap]).toEqual([1000, 850, 150]);
        expect(kpi.departments.map(d => [d.departmentErpId, d.amount, d.state]).sort()).toEqual([
            ['dept-1', 600, 'counted'],
            ['dept-2', 250, 'counted'],
        ]);
    });

    it('adds the department line of a territory plan like a department plan', async () => {
        await approvedCompany(1000);
        await approveDepartment(await departmentPlan('dept-3', 400));
        await f.dataSource.query(
            `UPDATE sales_plan SET "territoryId" = 99 WHERE "departmentErpId" = 'dept-3'`,
        );
        const [kpi] = (await gap().read(ctx, '2026-12')).kpis;
        expect([kpi.departmentsAmount, kpi.gap]).toEqual([400, 600]);
    });

    it('does not add a draft plan, a plan of another period or a month without a company plan', async () => {
        await approvedCompany(1000);
        await departmentPlan('dept-1', 400);
        await approveDepartment(await departmentPlan('dept-2', 300, '2026-11-01', '2026-12-31'));
        const result = await gap().read(ctx, '2026-12');
        const [kpi] = result.kpis;
        expect([kpi.departmentsAmount, kpi.gap]).toEqual([0, 1000]);
        expect(kpi.departments.map(d => [d.departmentErpId, d.state]).sort()).toEqual([
            ['dept-1', 'notApproved'],
            ['dept-2', 'otherPeriod'],
        ]);
        expect((await gap().read(ctx, '2027-05')).kpis).toEqual([]);
    });

    it('is refused to every scope but the company-wide one', async () => {
        await approvedCompany(1000);
        await approveDepartment(await departmentPlan('dept-1', 600));
        for (const who of [
            headTeam(),
            manager(),
            person('own', '77', 'marketer-1'),
            person('team', '88', 'head-other', { 'mgr-other': '89' }),
        ]) {
            f.scope = who;
            await expect(gap().read(ctx, '2026-12')).rejects.toBeInstanceOf(ForbiddenError);
        }
    });

    it('refuses a malformed month', async () => {
        await expect(gap().read(ctx, '2026-13')).rejects.toThrow(/Invalid month/);
    });
});
