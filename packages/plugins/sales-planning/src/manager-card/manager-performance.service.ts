import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ctxQueryBounded } from 'shared';

import { monthBounds } from '../gap/month-bounds';
import { SalesPlanFactService } from '../sales-plan-fact.service';
import { SalesPlanLinesService } from '../sales-plan-lines.service';
import { brandNames, type ManagerPerformanceRow } from './manager-performance-rules';
import type { FrozenKpi, FrozenSet } from '../types';

interface LineRow {
    versionId: number;
    lineId: number;
    planNumber: string;
    periodStart: string;
    periodEnd: string;
    snapshot: { kpis?: Record<string, FrozenKpi>; sets?: Record<string, FrozenSet> } | null;
}

const LINE_CEILING = 200;

// The manager's lines of the approved plans of a month, with plan and fact; the plan scope decides what the caller sees.
@Injectable()
export class ManagerPerformanceService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly facts: SalesPlanFactService,
    ) {}

    async read(
        ctx: RequestContext,
        administratorId: string,
        month: string,
    ): Promise<ManagerPerformanceRow[]> {
        const { from, to } = monthBounds(month);
        const found = await ctxQueryBounded<LineRow>(
            this.connection,
            ctx,
            `SELECT v."id" AS "versionId", l."id" AS "lineId", p."number" AS "planNumber",
                    p."periodStart"::text AS "periodStart", p."periodEnd"::text AS "periodEnd", v."snapshot"
               FROM "administrator" a
               JOIN "sales_plan_line" l ON l."kind" = 'manager' AND l."subjectId" = a."customFieldsErpid"
               JOIN "sales_plan_version" v ON v."id" = l."versionId" AND v."status" = 'approved'
               JOIN "sales_plan" p ON p."effectiveVersionId" = v."id"
              WHERE a."id"::text = $1 AND a."deletedAt" IS NULL
                AND p."periodStart" <= $3 AND p."periodEnd" >= $2
              ORDER BY p."number", l."id"`,
            [administratorId, from, to],
            LINE_CEILING,
        );
        const byVersion = new Map<number, LineRow[]>();
        for (const row of found)
            byVersion.set(row.versionId, [...(byVersion.get(row.versionId) ?? []), row]);
        const mayReadFact = ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]);
        const out: ManagerPerformanceRow[] = [];
        for (const [versionId, rows] of byVersion) {
            const view = await this.lines.visibleLines(ctx, versionId);
            if (!view) continue;
            const shown = new Map(view.shown.map(line => [line.id as number, line]));
            const mine = rows.filter(row => shown.has(row.lineId));
            if (mine.length === 0) continue;
            const fact = await this.facts.fact(
                ctx,
                versionId,
                null,
                mayReadFact,
                mine.map(r => r.lineId),
            );
            for (const row of mine) {
                const figure = fact.rows.find(f => f.lineId === String(row.lineId));
                const line = shown.get(row.lineId);
                if (!figure || !line) continue;
                const kpi = row.snapshot?.kpis?.[line.metric];
                out.push({
                    versionId,
                    factSource: kpi?.factSource ?? null,
                    lineId: String(row.lineId),
                    planNumber: row.planNumber,
                    metric: line.metric,
                    name: kpi?.name ?? line.metric,
                    unit: kpi?.unit ?? 'money',
                    brands: brandNames(kpi, row.snapshot?.sets ?? {}),
                    periodStart: row.periodStart,
                    periodEnd: row.periodEnd,
                    plan: figure.plan,
                    fact: figure.fact,
                    unavailableReason: figure.unavailableReason,
                });
            }
        }
        return out;
    }
}
