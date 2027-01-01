import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';
import { monthBounds } from './month-bounds';

import { COMPANY_MODEL_KIND as COMPANY_KIND } from '../company-plan-rules';
import { hierarchySummableKpis } from '../plan-kpi-lines';
import { SalesPlanScopeService } from '../sales-plan-scope.service';
import type { PlanBasis, PlanSnapshot } from '../types';
import {
    companyGapKpi,
    departmentState,
    sumByMetric,
    type CompanyGapKpi,
    type GapDepartmentRow,
} from './company-gap-rules';

const COMPANY_CEILING = 500;
const DEPARTMENT_CEILING = 5_000;

export interface CompanyGapDto {
    month: string;
    companyPlanNumber: string | null;
    kpis: CompanyGapKpi[];
}

interface CompanyRow {
    number: string;
    basis: PlanBasis;
    snapshot: PlanSnapshot | null;
    metric: string;
    amount: string;
}

interface DepartmentPlanRow {
    id: string;
    number: string;
    departmentErpId: string;
    name: string | null;
    periodStart: string;
    periodEnd: string;
    basis: PlanBasis | null;
    approved: boolean;
    metric: string | null;
    amount: string | null;
}

// The company plan of a month against the departments' plans: information only, for the company-wide scope.
@Injectable()
export class CompanyGapService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
    ) {}

    async read(ctx: RequestContext, month: string): Promise<CompanyGapDto> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind !== 'all') throw new ForbiddenError();
        const { from, to } = monthBounds(month);
        const company = await ctxQueryBounded<CompanyRow>(
            this.connection,
            ctx,
            `SELECT p."number", v."basis", v."snapshot", l."metric", SUM(l."amount")::text AS "amount"
               FROM "sales_plan" p
               JOIN "planning_model" m ON m."id" = p."modelId"
               JOIN "planning_model_kind" k ON k."id" = m."kindId" AND k."code" = $3
               JOIN "sales_plan_version" v ON v."id" = p."effectiveVersionId" AND v."status" = 'approved'
               JOIN "sales_plan_line" l ON l."versionId" = v."id" AND l."kind" = 'company'
              WHERE p."periodStart" = $1 AND p."periodEnd" = $2
              GROUP BY p."number", v."basis", v."snapshot", l."metric"`,
            [from, to, COMPANY_KIND],
            COMPANY_CEILING,
        );
        const departments = await ctxQueryBounded<DepartmentPlanRow>(
            this.connection,
            ctx,
            `SELECT p."id"::text AS "id", p."number", p."departmentErpId", d."name",
                    p."periodStart"::text AS "periodStart", p."periodEnd"::text AS "periodEnd",
                    v."basis", (v."id" IS NOT NULL) AS "approved", l."metric", l."amount"::text AS "amount"
               FROM "sales_plan" p
               LEFT JOIN "department" d ON d."erpId" = p."departmentErpId"
               LEFT JOIN "sales_plan_version" v ON v."id" = p."effectiveVersionId" AND v."status" = 'approved'
               LEFT JOIN "sales_plan_line" l ON l."versionId" = v."id" AND l."kind" = 'department' AND l."parentLineId" IS NULL
              WHERE p."departmentErpId" IS NOT NULL
                AND p."periodStart" <= $2 AND p."periodEnd" >= $1`,
            [from, to],
            DEPARTMENT_CEILING,
        );
        const assigned = await this.assigned(ctx, from, to);
        return this.compose(month, from, to, company, departments, assigned);
    }

    private async assigned(
        ctx: RequestContext,
        from: string,
        to: string,
    ): Promise<Map<string, number>> {
        const rows = await ctxQueryBounded<{ metric: string; amount: string }>(
            this.connection,
            ctx,
            `SELECT a."metric", SUM(a."amount")::text AS "amount"
               FROM "sales_plan" p
               JOIN "planning_model" m ON m."id" = p."modelId"
               JOIN "planning_model_kind" k ON k."id" = m."kindId" AND k."code" = $3
               JOIN "sales_plan_version" v ON v."id" = p."effectiveVersionId" AND v."status" = 'approved'
               JOIN "sales_plan_company_assignment" a ON a."versionId" = v."id"
              WHERE p."periodStart" = $1 AND p."periodEnd" = $2
              GROUP BY a."metric"`,
            [from, to, COMPANY_KIND],
            COMPANY_CEILING,
        );
        return new Map(rows.map(row => [row.metric, Number(row.amount)]));
    }

    private compose(
        month: string,
        from: string,
        to: string,
        company: CompanyRow[],
        plans: DepartmentPlanRow[],
        assigned: ReadonlyMap<string, number>,
    ): CompanyGapDto {
        const basis = company[0]?.basis ?? null;
        const additive = hierarchySummableKpis(company[0]?.snapshot ?? null);
        const kpis = sumByMetric(company)
            .filter(row => additive.has(row.metric))
            .map(row => {
                const rows: GapDepartmentRow[] = plans
                    .filter(plan => plan.metric === row.metric || !plan.approved)
                    .map(plan => {
                        const state = departmentState({
                            approved: plan.approved,
                            samePeriod: plan.periodStart === from && plan.periodEnd === to,
                            sameBasis: plan.basis === basis,
                        });
                        return {
                            departmentErpId: plan.departmentErpId,
                            departmentName: plan.name ?? plan.departmentErpId,
                            planId: plan.id,
                            number: plan.number,
                            amount: state === 'counted' ? Number(plan.amount) : null,
                            state,
                        };
                    });
                const name = company[0]?.snapshot?.kpis[row.metric]?.name ?? row.metric;
                const unit = company[0]?.snapshot?.kpis[row.metric]?.unit ?? 'money';
                return companyGapKpi(
                    row.metric,
                    name,
                    unit,
                    Number(row.amount),
                    dedupe(rows),
                    assigned.get(row.metric) ?? 0,
                );
            });
        return {
            month,
            companyPlanNumber: company[0]?.number ?? null,
            kpis,
        };
    }
}

// An unapproved plan has no line rows, so it appears once per plan.
const dedupe = (rows: GapDepartmentRow[]): GapDepartmentRow[] => {
    const seen = new Set<string>();
    return rows.filter(row => (seen.has(row.planId) ? false : (seen.add(row.planId), true)));
};
