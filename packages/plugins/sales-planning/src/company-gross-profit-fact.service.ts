import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError, findBounded } from 'shared';

import { CompanyWeightFactService, type TerritoryPlanRow } from './company-weight-fact.service';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { noFact, type Outcomes } from './kpi-fact-outcome';
import { PLAN_LINE_CEILING } from './types';

export type TerritoryOutcomes = (
    version: SalesPlanVersion,
    lines: readonly SalesPlanLine[],
    plan: SalesPlan,
) => Promise<Outcomes>;

// Company line gross profit fact: the sum of the primary territory plans' facts of the month, each read by the
// per-territory reader passed in; a territory without an approved plan or a readable fact leaves the line with a reason.
@Injectable()
export class CompanyGrossProfitFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly territories: CompanyWeightFactService,
    ) {}

    async read(
        ctx: RequestContext,
        input: { version: SalesPlanVersion; plan: SalesPlan; code: string },
        reader: TerritoryOutcomes,
    ): Promise<Outcomes> {
        const { version, plan, code } = input;
        if (!version.snapshot?.kpis[code]) return noFact('no fact source');
        if (version.basis !== 'sales') return noFact('sales basis only');
        try {
            const rows = await this.territories.territoryRows(ctx, plan);
            if (rows.length === 0) return noFact('territory without plan');
            let total = 0;
            let withoutVat = false;
            for (const row of rows) {
                const figure = await this.territoryFact(ctx, row, code, reader);
                if (typeof figure === 'string') return noFact(figure);
                total += figure.fact;
                withoutVat ||= figure.withoutVat;
            }
            return () => ({
                fact: total,
                reason: null,
                outside: null,
                linesWithoutVat: withoutVat,
            });
        } catch (error) {
            if (error instanceof QueryTooLargeError) return noFact('fact request too large');
            throw error;
        }
    }

    private async territoryFact(
        ctx: RequestContext,
        row: TerritoryPlanRow,
        code: string,
        reader: TerritoryOutcomes,
    ): Promise<{ fact: number; withoutVat: boolean } | string> {
        if (row.planId === null || row.versionId === null) return 'territory without plan';
        const [version, plan] = await Promise.all([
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
        const outcome = (await reader(version, lines, plan))(top.id as number);
        return outcome.fact === null
            ? (outcome.reason ?? 'analytics unavailable')
            : { fact: outcome.fact, withoutVat: outcome.linesWithoutVat ?? false };
    }
}
