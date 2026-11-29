import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { PlanFacts } from './plan-request-body';

interface FactsRow {
    versionId: number;
    status: string;
    versionUuid: string;
    versionNumber: number;
    planId: number;
    planNumber: string;
    periodStart: string;
    periodEnd: string;
    basis: string;
    justification: string | null;
    departmentErpId: string;
    departmentName: string | null;
    ownerErpId: string | null;
    currency: string | null;
}

const FACTS_SQL = `SELECT v.id AS "versionId", v.status, v.uuid AS "versionUuid", v."versionNumber",
        p.id AS "planId", p.number AS "planNumber", p."periodStart"::text AS "periodStart",
        p."periodEnd"::text AS "periodEnd", v.basis, v.justification,
        p."departmentErpId", d.name AS "departmentName", a."customFieldsErpid" AS "ownerErpId",
        (SELECT "defaultCurrencyCode" FROM channel ORDER BY id LIMIT 1) AS currency
    FROM sales_plan_version v
    JOIN sales_plan p ON p.id = v."planId"
    LEFT JOIN department d ON d."erpId" = p."departmentErpId"
    LEFT JOIN administrator a ON a.id::text = p."ownerAdministratorId"
    WHERE v.id = $1`;

const TOTALS_SQL = `SELECT metric, SUM(amount)::bigint AS "amountMinor" FROM sales_plan_line
    WHERE "versionId" = $1 AND "parentLineId" IS NULL GROUP BY metric ORDER BY metric LIMIT 50`;

export type PlanFactsResult =
    | { kind: 'ready'; facts: PlanFacts }
    | { kind: 'skipped'; reason: 'not-submitted' | 'no-owner' | 'missing' };

// Reads the plan tables of the sales-planning plugin directly; the plan data never leaves mivend in another shape.
@Injectable()
export class PlanFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, versionId: number): Promise<PlanFactsResult> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [versionId]);
        if (!row) return { kind: 'skipped', reason: 'missing' };
        if (row.status !== 'submitted') return { kind: 'skipped', reason: 'not-submitted' };
        if (!row.ownerErpId || !row.currency) return { kind: 'skipped', reason: 'no-owner' };
        const totals = await ctxQuery<Array<{ metric: string; amountMinor: string }>>(
            this.connection,
            ctx,
            TOTALS_SQL,
            [versionId],
        );
        return {
            kind: 'ready',
            facts: {
                ...row,
                ownerErpId: row.ownerErpId,
                currency: row.currency,
                totals: totals.map(t => ({ metric: t.metric, amountMinor: Number(t.amountMinor) })),
            },
        };
    }
}
