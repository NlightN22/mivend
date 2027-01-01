import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError, findBounded } from 'shared';

import { CompanyWeightFactService, type TerritoryPlanRow } from './company-weight-fact.service';
import { CountFactService } from './count-fact.service';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { noFact, type Outcomes } from './kpi-fact-outcome';
import type { SplitRead } from './kpi-fact-source.service';
import { PLAN_LINE_CEILING } from './types';

// Company line of a count KPI: the sum of the primary territory plans' counts. A partner has one open primary
// territory, so it is counted once; a territory without an approved plan or without a figure leaves the line with a reason.
@Injectable()
export class CompanyCountFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly territories: CompanyWeightFactService,
        private readonly counts: CountFactService,
    ) {}

    async read(
        ctx: RequestContext,
        input: { version: SalesPlanVersion; plan: SalesPlan; code: string },
        read: SplitRead,
    ): Promise<Outcomes> {
        const { version, plan, code } = input;
        if (!version.snapshot?.kpis[code]) return noFact('no fact source');
        if (version.basis !== 'sales') return noFact('sales basis only');
        try {
            const rows = await this.territories.territoryRows(ctx, plan);
            if (rows.length === 0) return noFact('territory without plan');
            let total = 0;
            for (const row of rows) {
                const figure = await this.territoryFact(ctx, row, code, read);
                if (typeof figure === 'string') return noFact(figure);
                total += figure;
            }
            return () => ({ fact: total, reason: null, outside: null });
        } catch (error) {
            if (error instanceof QueryTooLargeError) return noFact('fact request too large');
            throw error;
        }
    }

    private async territoryFact(
        ctx: RequestContext,
        row: TerritoryPlanRow,
        code: string,
        read: SplitRead,
    ): Promise<number | string> {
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
        const outcome = (await this.counts.read(ctx, { version, plan, code, lines, read }))(
            top.id as number,
        );
        if (read.budget.exceeded) return 'fact request too large';
        return outcome.fact ?? outcome.reason ?? 'analytics unavailable';
    }
}
