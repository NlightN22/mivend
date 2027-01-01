import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError, findBounded } from 'shared';
import { In } from 'typeorm';

import { CompanyWeightFactService, type TerritoryPlanRow } from './company-weight-fact.service';
import { CountFactService } from './count-fact.service';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { noFact, type Outcomes } from './kpi-fact-outcome';
import type { SplitRead } from './kpi-fact-source.service';
import { PLAN_LINE_CEILING } from './types';

const TERRITORY_CEILING = 500;
const LINES_CEILING = PLAN_LINE_CEILING * 5;

interface Loaded {
    versions: Map<number, SalesPlanVersion>;
    plans: Map<number, SalesPlan>;
    lines: Map<number, SalesPlanLine[]>;
}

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
            const loaded = await this.preload(ctx, rows, code);
            let total = 0;
            for (const row of rows) {
                const figure = await this.territoryFact(ctx, row, loaded, code, read);
                if (typeof figure === 'string') return noFact(figure);
                total += figure;
            }
            return () => ({ fact: total, reason: null, outside: null });
        } catch (error) {
            if (error instanceof QueryTooLargeError) return noFact('fact request too large');
            throw error;
        }
    }

    // Versions, plans and lines of every territory in three bounded reads, not three reads per territory.
    private async preload(
        ctx: RequestContext,
        rows: readonly TerritoryPlanRow[],
        code: string,
    ): Promise<Loaded> {
        const planned = rows.filter(r => r.planId !== null && r.versionId !== null);
        const versionIds = planned.map(r => r.versionId as number);
        const lines = new Map<number, SalesPlanLine[]>();
        if (versionIds.length === 0) return { versions: new Map(), plans: new Map(), lines };
        const [versions, plans, lineRows] = await Promise.all([
            findBounded(
                this.connection.getRepository(ctx, SalesPlanVersion),
                { where: { id: In(versionIds) } },
                TERRITORY_CEILING,
            ),
            findBounded(
                this.connection.getRepository(ctx, SalesPlan),
                { where: { id: In(planned.map(r => r.planId as number)) } },
                TERRITORY_CEILING,
            ),
            findBounded(
                this.connection.getRepository(ctx, SalesPlanLine),
                { where: { versionId: In(versionIds), metric: code }, order: { id: 'ASC' } },
                LINES_CEILING,
            ),
        ]);
        for (const line of lineRows) {
            lines.set(line.versionId, [...(lines.get(line.versionId) ?? []), line]);
        }
        return {
            versions: new Map(versions.map(v => [v.id as number, v])),
            plans: new Map(plans.map(p => [p.id as number, p])),
            lines,
        };
    }

    private async territoryFact(
        ctx: RequestContext,
        row: TerritoryPlanRow,
        loaded: Loaded,
        code: string,
        read: SplitRead,
    ): Promise<number | string> {
        if (row.planId === null || row.versionId === null) return 'territory without plan';
        const version = loaded.versions.get(row.versionId);
        const plan = loaded.plans.get(row.planId);
        const lines = loaded.lines.get(row.versionId) ?? [];
        const top = lines.find(l => l.parentLineId === null && l.kind === 'department');
        if (!version || !plan || !top || !version.snapshot?.kpis[code]) {
            return 'territory without plan';
        }
        const outcome = (await this.counts.read(ctx, { version, plan, code, lines, read }))(
            top.id as number,
        );
        if (read.budget.exceeded) return 'fact request too large';
        return outcome.fact ?? outcome.reason ?? 'analytics unavailable';
    }
}
