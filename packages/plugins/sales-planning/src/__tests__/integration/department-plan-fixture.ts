import type { LineDraft } from '../../line-tree';
import type { PlanScope } from '../../sales-plan-scope.service';
import { ctx, f, versionOf } from './company-plan-fixture';
import { director, headTeam, manager } from './company-plan-scopes';

export const approveAll = async (versionId: number): Promise<void> => {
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
export const departmentPlan = async (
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

export const approveDepartment = async (versionId: number): Promise<void> => {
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
