import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { planVersionNumber } from '@mivend/plugin-sales-planning';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { loadDistributionFacts } from '../plan/distribution-plan-facts';
import { CANCEL_TOTAL_METRICS, type PlanCancelFacts } from './plan-cancel-body';

type FactsRow = Omit<
    PlanCancelFacts,
    'versionNumber' | 'totals' | 'activeCustomers' | 'initiatorErpId' | 'currency'
> & {
    versionId: number;
    isDistribution: boolean;
    planNumber: string;
    revisionOfPlan: number;
    initiatorErpId: string | null;
    currency: string | null;
};

const FACTS_SQL = `SELECT c.id AS "cancellationId", c.number AS "cancellationNumber", c.revision, c.reason,
        c."versionId", v.uuid AS "versionUuid", v."versionNumber" AS "revisionOfPlan", pl.id AS "planId",
        pl.number AS "planNumber", pl."periodStart"::text AS "periodStart", pl."periodEnd"::text AS "periodEnd",
        CASE WHEN co.id IS NULL THEN 'department' ELSE 'company' END AS "scopeKind",
        EXISTS (SELECT 1 FROM sales_plan_line l
          WHERE l."versionId" = c."versionId" AND l.kind = 'distribution') AS "isDistribution",
        COALESCE(co.id, pl."departmentErpId") AS "departmentErpId",
        COALESCE(co.name, d.name) AS "departmentName", a."customFieldsErpid" AS "initiatorErpId",
        (SELECT "defaultCurrencyCode" FROM channel ORDER BY id LIMIT 1) AS currency,
        (SELECT count(DISTINCT l."subjectId")::int FROM sales_plan_line l
          WHERE l."versionId" = c."versionId" AND l.kind = 'partner') AS "customerCount",
        CASE WHEN pl."territoryId" IS NULL THEN NULL ELSE
            (SELECT count(DISTINCT r."productTerritoryId")::int FROM sales_plan_version_range r
              WHERE r."versionId" = c."versionId") END AS "productTerritoryCount"
    FROM sales_plan_cancellation c
    JOIN sales_plan pl ON pl.id = c."planId"
    JOIN sales_plan_version v ON v.id = c."versionId"
    LEFT JOIN department d ON d."erpId" = pl."departmentErpId"
    LEFT JOIN LATERAL (SELECT min(l."subjectId") AS id,
            CASE WHEN count(DISTINCT l."subjectId") = 1 THEN left(min(org."legalName"), 200)
                ELSE 'Организации компании (' || count(DISTINCT l."subjectId") || ')' END AS name
        FROM sales_plan_line l LEFT JOIN organization_requisites org ON org."erpId" = l."subjectId"
        WHERE l."versionId" = c."versionId" AND l.kind = 'company') co ON true
    LEFT JOIN administrator a ON a.id::text = c."initiatorAdministratorId"
    WHERE c.id = $1`;

const TOTALS_SQL = `SELECT metric, sum(amount)::text AS amount FROM sales_plan_line
    WHERE "versionId" = $1 AND "parentLineId" IS NULL AND metric = ANY($2::text[])
    GROUP BY metric ORDER BY metric DESC`;

const COUNT_TOTALS_SQL = `SELECT l.amount::text AS amount FROM sales_plan_line l
    JOIN sales_plan_version v ON v.id = l."versionId"
    WHERE l."versionId" = $1 AND l."parentLineId" IS NULL
      AND v.snapshot->'kpis'->l.metric->>'unit' = 'count'`;

// Reads the plan tables of the sales-planning plugin directly, like the part approval request does.
@Injectable()
export class PlanCancelFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null when the initiator has no ERP user id or there is no currency to send.
    async load(ctx: RequestContext, cancellationId: number): Promise<PlanCancelFacts | null> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [cancellationId]);
        if (!row?.initiatorErpId || !row.currency) return null;
        const { versionId, planNumber, revisionOfPlan, isDistribution, ...facts } = row;
        const common = {
            initiatorErpId: row.initiatorErpId,
            currency: row.currency,
            versionNumber: planVersionNumber(planNumber, revisionOfPlan),
        };
        if (isDistribution) {
            const whole = await loadDistributionFacts(this.connection, ctx, versionId);
            return {
                ...facts,
                ...common,
                ...whole,
                scopeKind: 'company',
                totals: [],
                activeCustomers: null,
            };
        }
        const totals = await ctxQueryBounded<{ metric: string; amount: string }>(
            this.connection,
            ctx,
            TOTALS_SQL,
            [versionId, [...CANCEL_TOTAL_METRICS]],
            CANCEL_TOTAL_METRICS.length,
        );
        const counts = await ctxQueryBounded<{ amount: string }>(
            this.connection,
            ctx,
            COUNT_TOTALS_SQL,
            [versionId],
            20,
        );
        return {
            ...facts,
            activeCustomers: counts.length === 1 ? Number(counts[0].amount) : null,
            ...common,
            totals: totals.map(t => ({ metric: t.metric, amountMinor: Number(t.amount) })),
        };
    }
}
