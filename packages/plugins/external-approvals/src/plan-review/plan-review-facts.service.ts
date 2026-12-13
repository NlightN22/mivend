import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { derivedMembershipSql } from '@mivend/plugin-territories';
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
           AND COALESCE(v.snapshot->'kpis'->l.metric->>'unit', 'money') = 'money'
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

    // Plans with an approved version and a not yet acknowledged change that still reaches their members (the summaries join), or an open task.
    candidatePlanIds(ctx: RequestContext): Promise<Array<{ id: number }>> {
        return ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT p.id FROM sales_plan p JOIN territory t ON t.id = p."territoryId" AND t.type <> 'product'
              WHERE (p."effectiveVersionId" IS NOT NULL AND EXISTS (
                        SELECT 1 FROM territory_range_change ch
                          JOIN territory_counterparty_product x ON x."territoryId" = ch."territoryId"
                           AND x."counterpartyId" = ANY(ch."counterpartyIds") AND x."productId" = ANY(ch."productIds")
                           AND (x."validTo" IS NULL OR x."validTo" > ch."effectiveFrom")
                          JOIN (${derivedMembershipSql()}) m ON m."territoryId" = p."territoryId" AND m."counterpartyId" = x."counterpartyId"
                           AND daterange(m."validFrom", m."validTo") && daterange(x."validFrom", x."validTo")
                         WHERE ch."channelId" = t."channelId" AND ch."territoryId" <> p."territoryId"
                           AND ch."createdAt" > p."createdAt"
                           AND ch."effectiveFrom" <= p."periodEnd"
                           AND NOT EXISTS (
                                SELECT 1 FROM sales_plan_version v2
                                 WHERE v2."planId" = p.id AND v2.status IN ('draft', 'submitted', 'approved', 'superseded')
                                   AND v2."acknowledgedRangeChanges" @> to_jsonb(ch.uuid::text))
                           AND NOT EXISTS (SELECT 1 FROM sales_plan_range_dismissal dm
                                 WHERE dm."planId" = p.id AND dm."changeUuid" = ch.uuid)))
                 OR EXISTS (SELECT 1 FROM external_plan_review_task k WHERE k."planId" = p.id AND k.status = 'open')`,
            [],
            50_000,
        );
    }
}
