import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { loadDistributionFacts } from './distribution-plan-facts';
import type { CompanyTotalFact, PartFacts } from './plan-request-body';

interface FactsRow extends Omit<PartFacts, 'submitterErpId' | 'currency' | 'amountMinor'> {
    status: string;
    lineSubjectId: string;
    submitterErpId: string | null;
    currency: string | null;
    amountMinor: string;
}

const FACTS_SQL = `SELECT p.id AS "partId", p.uuid AS "partUuid", p.revision AS "partRevision",
        p.number AS "partNumber", p.kind AS "partKind", p.status, p."versionId", pl.id AS "planId",
        pl."periodStart"::text AS "periodStart", pl."periodEnd"::text AS "periodEnd", v.basis,
        v.justification, l."subjectId" AS "lineSubjectId",
        CASE l.kind WHEN 'company' THEN l."subjectId" ELSE pl."departmentErpId" END AS "departmentErpId",
        CASE l.kind WHEN 'company' THEN org."legalName" ELSE d.name END AS "departmentName",
        CASE l.kind WHEN 'company' THEN org."legalName" WHEN 'department' THEN ad.name
             ELSE NULLIF(trim(concat(a."firstName", ' ', a."lastName")), '') END AS "subjectName",
        sub."customFieldsErpid" AS "submitterErpId", l.metric,
        v.snapshot->'kpis'->l.metric->>'factSource' AS "factSource",
        COALESCE(v.snapshot->'kpis'->l.metric->>'unit', 'money') AS unit, l.amount AS "amountMinor",
        (SELECT "defaultCurrencyCode" FROM channel ORDER BY id LIMIT 1) AS currency
    FROM sales_plan_part p
    JOIN sales_plan pl ON pl.id = p."planId"
    JOIN sales_plan_version v ON v.id = p."versionId"
    JOIN sales_plan_line l ON l.id = p."anchorLineId"
    LEFT JOIN department d ON d."erpId" = pl."departmentErpId"
    LEFT JOIN department ad ON l.kind = 'department' AND ad."erpId" = l."subjectId"
    LEFT JOIN administrator a ON l.kind IN ('head', 'manager') AND a."customFieldsErpid" = l."subjectId"
    LEFT JOIN organization_requisites org ON l.kind = 'company' AND org."erpId" = l."subjectId"
    LEFT JOIN administrator sub ON sub.id::text = p."submittedByAdministratorId"
    WHERE p.id = $1`;

// One line per KPI of the company (unique per version, company and KPI).
const COMPANY_TOTALS_SQL = `SELECT l.metric, l.amount::text AS amount,
        v.snapshot->'kpis'->l.metric->>'factSource' AS "factSource",
        COALESCE(v.snapshot->'kpis'->l.metric->>'unit', 'money') AS unit
    FROM sales_plan_line l JOIN sales_plan_version v ON v.id = l."versionId"
    WHERE l."versionId" = $1 AND l.kind = 'company' AND l."subjectId" = $2
    ORDER BY l.metric DESC`;

const COMPANY_KPI_CEILING = 200;

export type PartFactsResult =
    | { kind: 'ready'; facts: PartFacts }
    | { kind: 'skipped'; reason: 'not-submitted' | 'no-submitter' | 'missing' };

// Reads the plan tables of the sales-planning plugin directly; the plan data never leaves mivend in another shape.
@Injectable()
export class PlanFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, partId: number): Promise<PartFactsResult> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [partId]);
        if (!row) return { kind: 'skipped', reason: 'missing' };
        if (row.status !== 'submitted') return { kind: 'skipped', reason: 'not-submitted' };
        if (!row.submitterErpId || !row.currency)
            return { kind: 'skipped', reason: 'no-submitter' };
        const { lineSubjectId, ...facts } = row;
        return {
            kind: 'ready',
            facts: {
                ...facts,
                ...(row.partKind === 'company' && {
                    companyTotals: await this.companyTotals(ctx, row.versionId, lineSubjectId),
                }),
                ...(row.partKind === 'distribution' &&
                    (await loadDistributionFacts(this.connection, ctx, row.versionId))),
                submitterErpId: row.submitterErpId,
                currency: row.currency,
                amountMinor: Number(row.amountMinor),
            },
        };
    }

    private async companyTotals(
        ctx: RequestContext,
        versionId: number,
        companyErpId: string,
    ): Promise<CompanyTotalFact[]> {
        const rows = await ctxQueryBounded<{
            metric: string;
            amount: string;
            unit: string;
            factSource: string | null;
        }>(
            this.connection,
            ctx,
            COMPANY_TOTALS_SQL,
            [versionId, companyErpId],
            COMPANY_KPI_CEILING,
        );
        return rows.map(line => ({
            metric: line.metric,
            unit: line.unit,
            factSource: line.factSource,
            amountMinor: Number(line.amount),
        }));
    }
}
