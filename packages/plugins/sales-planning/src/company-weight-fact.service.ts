import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError, ctxQueryBounded, findBounded } from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { noFact, type Outcomes } from './kpi-fact-outcome';
import type { FactRead } from './kpi-fact-tables';
import { PLAN_LINE_CEILING } from './types';
import { WeightFactService } from './weight-fact.service';

const TERRITORY_CEILING = 500;

export interface TerritoryPlanRow {
    territoryId: number;
    channelId: number;
    planId: number | null;
    versionId: number | null;
}

// Company line weight fact: the sum of the primary territory plans' facts of the month; a territory with no
// approved plan of the KPI, or one unreadable, leaves the line with a reason.
@Injectable()
export class CompanyWeightFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly weights: WeightFactService,
    ) {}

    async read(
        ctx: RequestContext,
        input: {
            version: SalesPlanVersion;
            plan: SalesPlan;
            code: string;
            lines: readonly SalesPlanLine[];
        },
        read: Pick<FactRead, 'calls'>,
    ): Promise<Outcomes> {
        const { version, plan, code } = input;
        if (!version.snapshot?.kpis[code]) return noFact('no fact source');
        if (version.basis !== 'sales') return noFact('sales basis only');
        try {
            const territories = await this.territoryRows(ctx, plan);
            if (territories.length === 0) return noFact('territory without plan');
            let total = 0;
            let withoutWeight = 0;
            for (const row of territories) {
                const figure = await this.territoryFact(ctx, row, code, read);
                if (typeof figure === 'string') return noFact(figure);
                total += figure.fact;
                withoutWeight += figure.withoutWeight;
            }
            return () => ({
                fact: total,
                reason: null,
                outside: null,
                linesWithoutWeight: withoutWeight,
            });
        } catch (error) {
            if (error instanceof QueryTooLargeError) return noFact('fact request too large');
            throw error;
        }
    }

    territoryRows(ctx: RequestContext, plan: SalesPlan): Promise<TerritoryPlanRow[]> {
        return ctxQueryBounded<TerritoryPlanRow>(
            this.connection,
            ctx,
            `SELECT DISTINCT ON (t."id") t."id" AS "territoryId", t."channelId", p."id" AS "planId", v."id" AS "versionId"
                   FROM "territory" t
                   LEFT JOIN "sales_plan" p ON p."territoryId" = t."id"
                        AND p."periodStart" = $1 AND p."periodEnd" = $2
                   LEFT JOIN "sales_plan_version" v ON v."id" = p."effectiveVersionId" AND v."status" = 'approved'
                  WHERE t."status" = 'active' AND t."type" = 'primary'
                  ORDER BY t."id", (v."id" IS NOT NULL) DESC, p."id" DESC`,
            [plan.periodStart, plan.periodEnd],
            TERRITORY_CEILING,
        );
    }

    // The top line's fact of one territory plan, or the reason it has none.
    private async territoryFact(
        ctx: RequestContext,
        row: TerritoryPlanRow,
        code: string,
        read: Pick<FactRead, 'calls'>,
    ): Promise<{ fact: number; withoutWeight: number } | string> {
        if (row.planId === null || row.versionId === null) return 'territory without plan';
        const [version, territoryPlan] = await Promise.all([
            this.connection
                .getRepository(ctx, SalesPlanVersion)
                .findOneByOrFail({ id: row.versionId }),
            this.connection.getRepository(ctx, SalesPlan).findOneByOrFail({ id: row.planId }),
        ]);
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: row.versionId, metric: code }, order: { id: 'ASC' } },
            PLAN_LINE_CEILING,
        );
        const top = lines.find(l => l.parentLineId === null && l.kind === 'department');
        if (!top || !version.snapshot?.kpis[code]) return 'territory without plan';
        const outcome = (
            await this.weights.read(ctx, { version, plan: territoryPlan, code, lines }, read)
        )(top.id as number);
        return outcome.fact === null
            ? (outcome.reason ?? 'analytics unavailable')
            : { fact: outcome.fact, withoutWeight: outcome.linesWithoutWeight ?? 0 };
    }
}
