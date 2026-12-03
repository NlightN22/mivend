import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

export interface PlanReviewPlanFacts {
    planId: number;
    planNumber: string;
    departmentErpId: string;
    departmentName: string | null;
    territoryName: string;
    ownerErpId: string | null;
    planAmountMinor: number | null;
    currency: string | null;
}

const FACTS_SQL = `SELECT p.id AS "planId", p.number AS "planNumber", p."departmentErpId", d.name AS "departmentName",
        t.name AS "territoryName", a."customFieldsErpid" AS "ownerErpId", top.amount AS "planAmountMinor",
        (SELECT "defaultCurrencyCode" FROM channel ORDER BY id LIMIT 1) AS currency
    FROM sales_plan p
    JOIN territory t ON t.id = p."territoryId"
    JOIN sales_plan_version v ON v.id = p."effectiveVersionId"
    LEFT JOIN department d ON d."erpId" = p."departmentErpId"
    LEFT JOIN administrator a ON a.id::text = p."ownerAdministratorId"
    LEFT JOIN LATERAL (
        SELECT l.amount FROM sales_plan_line l
         WHERE l."versionId" = v.id AND l."parentLineId" IS NULL
         ORDER BY (v.snapshot->'kpis'->l.metric->>'factSource' = 'turnover') DESC NULLS LAST, l.id LIMIT 1
    ) top ON true
    WHERE p.id = $1`;

// Reads the plan tables of the sales-planning plugin directly, like the part approval request does.
@Injectable()
export class PlanReviewFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, planId: number): Promise<PlanReviewPlanFacts | null> {
        const [row] = await ctxQueryBounded<
            Omit<PlanReviewPlanFacts, 'planAmountMinor'> & { planAmountMinor: string | null }
        >(this.connection, ctx, FACTS_SQL, [planId], 1);
        if (!row) return null;
        return {
            ...row,
            planAmountMinor: row.planAmountMinor === null ? null : Number(row.planAmountMinor),
        };
    }

    // Territory plans of non-product territories that have an approved version and a newer range change, or an open task.
    candidatePlanIds(ctx: RequestContext): Promise<Array<{ id: number }>> {
        return ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT p.id FROM sales_plan p JOIN territory t ON t.id = p."territoryId" AND t.type <> 'product'
              WHERE (p."effectiveVersionId" IS NOT NULL AND EXISTS (
                        SELECT 1 FROM territory_range_change ch
                         WHERE ch."channelId" = t."channelId" AND ch."createdAt" > p."createdAt"))
                 OR EXISTS (SELECT 1 FROM external_plan_review_task k WHERE k."planId" = p.id AND k.status = 'open')`,
            [],
            50_000,
        );
    }
}
