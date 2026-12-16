import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { TerritoryScopeService, visibilityClause } from '@mivend/plugin-territories';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { SalesPlanMetric } from '../entities/sales-plan-metric.entity';
import { MAX_PLAN_MONTHS, monthsOf } from '../kpi-rules';
import { todayIso } from '@mivend/plugin-territories';
import { PLAN_BASES } from '../types';
import type { PartnerTotalPeriod } from './partner-total.types';

export interface TotalQueryBase {
    visibility: string | null;
    // The ERP ids of the people partners may be placed on; null for the whole company.
    team: string[] | null;
    // The top of what the caller sees; null for the whole company or a caller without an ERP user.
    root: string | null;
    params: Record<string, unknown>;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value: string): boolean =>
    ISO_DAY.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

// Who is asking (territory scope, reporting hierarchy) and what is asked (period, KPI, basis).
@Injectable()
export class PartnerTotalScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly territories: TerritoryScopeService,
        private readonly accessScope: AccessScopeService,
    ) {}

    async base(ctx: RequestContext, period: PartnerTotalPeriod): Promise<TotalQueryBase> {
        const { from, to, metric, basis } = period;
        if (!isDay(from) || !isDay(to) || from > to) throw new UserInputError('Invalid period');
        if (monthsOf(from, to).length > MAX_PLAN_MONTHS) {
            throw new UserInputError(`A period covers at most ${MAX_PLAN_MONTHS} months`);
        }
        if (!PLAN_BASES.includes(basis)) throw new UserInputError('Unknown basis');
        const kpi = await this.connection
            .getRepository(ctx, SalesPlanMetric)
            .findOneBy({ code: metric });
        if (!kpi) throw new UserInputError(`Unknown KPI "${metric}"`);
        if (!kpi.additive) throw new UserInputError('A ratio KPI is never summed');
        const today = todayIso();
        const scope = await this.territories.resolve(ctx);
        const visibility = visibilityClause(scope, today);
        let team: string[] | null = null;
        let root: string | null = null;
        if (scope.kind !== 'all') {
            root = await this.accessScope.getActorErpId(ctx);
            team = scope.kind === 'team' ? (scope.teamErpIds ?? []) : root ? [root] : [];
        }
        return {
            visibility: visibility?.sql ?? null,
            team,
            root,
            params: {
                ...visibility?.params,
                ctFrom: from,
                ctTo: to,
                ctToday: today,
                ctMetric: metric,
                ctBasis: basis,
                ctUnit: kpi.unit,
                ctSource: kpi.factSource,
                ctFilters: JSON.stringify(kpi.factFilters),
                // A scoped caller without ERP ids places nobody on a person; an IN list must not be empty.
                ...(scope.kind === 'all' ? {} : { ctTeam: team?.length ? team : [''] }),
            },
        };
    }

    // A derived table over the CTEs, so the shared list filter engine works on its columns.
    from(
        ctx: RequestContext,
        ctes: string,
        rows: string,
        params: Record<string, unknown>,
    ): SelectQueryBuilder<ObjectLiteral> {
        return this.connection
            .getRepository(ctx, SalesPlanMetric)
            .manager.createQueryBuilder()
            .from(`(WITH RECURSIVE ${ctes} ${rows})`, 'u')
            .setParameters(params);
    }
}
