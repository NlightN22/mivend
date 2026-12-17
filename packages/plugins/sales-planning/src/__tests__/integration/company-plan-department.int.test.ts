import { describe, expect, it } from 'vitest';

import type { LineDraft } from '../../line-tree';
import type { PlanScope } from '../../sales-plan-scope.service';
import { company, ctx, f, lineIdOf, useCompanyFixture, versionOf } from './company-plan-fixture';
import { director, headTeam, manager } from './company-plan-scopes';

useCompanyFixture();

describe('a department plan is unchanged', () => {
    const row = (key: string, parentKey: string | null, kind: LineDraft['kind']): LineDraft => ({
        key,
        parentKey,
        kind,
        subjectId: key,
        metric: 'turnover',
        targetAmount: 500,
        proposalAmount: null,
        amount: 500,
    });
    const chain = [
        row('dept-1', null, 'department'),
        row('head-1', 'dept-1', 'head'),
        row('mgr-1', 'head-1', 'manager'),
        row('partner-1', 'mgr-1', 'partner'),
    ];

    it('keeps its model, lines, order, allocation, f.parts and approval path', async () => {
        const planId = await f.write.create(ctx, {
            periodStart: new Date('2026-12-01'),
            periodEnd: new Date('2026-12-31'),
            departmentErpId: 'dept-1',
            basis: 'orders',
            kpiCodes: ['turnover'],
        });
        const versionId = await versionOf(planId);
        await f.write.saveLines(ctx, versionId, chain);
        const [plan] = await f.dataSource.query(
            `SELECT p."departmentErpId", p."territoryId", m.code FROM sales_plan p JOIN planning_model m ON m.id = p."modelId"`,
        );
        expect(plan).toEqual({
            departmentErpId: 'dept-1',
            territoryId: null,
            code: 'system-territory',
        });
        const stored = await f.dataSource.query(
            'SELECT id, "parentLineId", kind, "subjectId", amount FROM sales_plan_line ORDER BY id',
        );
        expect(
            stored.map((l: Record<string, string>) => [
                l.id,
                l.parentLineId,
                l.kind,
                l.subjectId,
                l.amount,
            ]),
        ).toEqual([
            [1, null, 'department', 'dept-1', '500'],
            [2, 1, 'head', 'head-1', '500'],
            [3, 2, 'manager', 'mgr-1', '500'],
            [4, 3, 'partner', 'partner-1', '500'],
        ]);
        const top = await f.linesService.lines(ctx, versionId, 'turnover', null, {}, true);
        expect(top.map(l => [l.subjectId, l.allocated, l.remainder, l.editable])).toEqual([
            ['dept-1', 500, 0, true],
        ]);
        const path: Array<[() => PlanScope, string]> = [
            [manager, 'mgr-1'],
            [headTeam, 'head-1'],
            [director, 'dept-1'],
        ];
        for (const [who, subject] of path) {
            f.scope = who();
            const partId = await f.parts.submit(ctx, await lineIdOf(subject));
            await f.decisions.applyDecision(ctx, {
                partId,
                revision: 1,
                outcome: 'approved',
                comment: null,
                decidedBy: 'approver',
            });
        }
        const rows = await f.dataSource.query(
            'SELECT kind, status, number FROM sales_plan_part ORDER BY id',
        );
        const planNumber = (await f.dataSource.query('SELECT number FROM sales_plan'))[0].number;
        expect(rows).toEqual([
            { kind: 'manager', status: 'approved', number: `${planNumber}-01-01` },
            { kind: 'head', status: 'approved', number: `${planNumber}-01-02` },
            { kind: 'department', status: 'approved', number: `${planNumber}-01-03` },
        ]);
        const [after] = await f.dataSource.query(
            `SELECT v.status, p."effectiveVersionId" FROM sales_plan p JOIN sales_plan_version v ON v."planId" = p.id`,
        );
        expect(after).toEqual({ status: 'approved', effectiveVersionId: versionId });
    });

    it('still allows one plan per department and period and refuses a company line in it', async () => {
        const args = {
            periodStart: new Date('2026-12-01'),
            periodEnd: new Date('2026-12-31'),
            departmentErpId: 'dept-1',
            basis: 'orders' as const,
            kpiCodes: ['turnover'],
        };
        const planId = await f.write.create(ctx, args);
        await expect(f.write.create(ctx, args)).rejects.toThrow(/department already has a plan/);
        await expect(
            f.write.create(ctx, {
                ...args,
                departmentErpId: 'dept-2',
                companyLines: [company('org-1', 1)],
            }),
        ).rejects.toThrow(/belong to a company plan/);
        await expect(
            f.write.saveLines(ctx, await versionOf(planId), [
                {
                    key: 'org-1',
                    kind: 'company',
                    subjectId: 'org-1',
                    metric: 'turnover',
                    targetAmount: 1,
                    amount: 1,
                },
            ]),
        ).rejects.toThrow(/belong to a company plan/);
    });
});
