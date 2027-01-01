import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { ctxQueryBounded, findBounded } from 'shared';
import { MAX_SALES_CALLS_PER_READ, newSliceCallBudget } from '@mivend/plugin-analytics';

import { CompanyWeightFactService } from '../company-weight-fact.service';
import { countMetricsOf } from '../count-kpi';
import { CountFactService } from '../count-fact.service';
import { SalesPlanLine } from '../entities/sales-plan-line.entity';
import { SalesPlanVersion } from '../entities/sales-plan-version.entity';
import { SalesPlan } from '../entities/sales-plan.entity';
import { COMPANY_MODEL_KIND } from '../company-plan-rules';
import type { SplitRead } from '../kpi-fact-source.service';
import { planModelKindCode } from '../plan-model-kind';
import { SalesPlanScopeService } from '../sales-plan-scope.service';
import { PLAN_LINE_CEILING } from '../types';
import {
    channelRows,
    type CompanyCountChannelDto,
    type TerritoryFigure,
} from './company-count-rows';

const ASSIGNMENT_CEILING = 5_000;
const CHANNEL_CEILING = 500;

// The company line of a count KPI is a list of channel rows, never one total: a partner has one owner per channel.
@Injectable()
export class CompanyCountChannelService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly territories: CompanyWeightFactService,
        private readonly counts: CountFactService,
    ) {}

    async read(
        ctx: RequestContext,
        versionId: number,
        mayReadFact: boolean,
    ): Promise<CompanyCountChannelDto[]> {
        if ((await this.scopes.resolve(ctx)).kind !== 'all') throw new ForbiddenError();
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        const plan = version
            ? await this.connection.getRepository(ctx, SalesPlan).findOneBy({ id: version.planId })
            : null;
        if (!version || !plan) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        const kind = await planModelKindCode(this.connection, ctx, plan.id as number);
        if (kind !== COMPANY_MODEL_KIND) {
            throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        }
        const kpis = version.snapshot?.kpis ?? {};
        const codes = [...countMetricsOf(kpis)];
        if (codes.length === 0) return [];
        const territories = await this.territories.territoryRows(ctx, plan);
        const names = await this.channelNames(
            ctx,
            territories.map(t => t.channelId),
        );
        const targets = await this.targets(ctx, versionId);
        const read: SplitRead = {
            budget: newSliceCallBudget(
                version.basis === 'sales' ? MAX_SALES_CALLS_PER_READ : undefined,
            ),
            scope: null,
        };
        const out: CompanyCountChannelDto[] = [];
        for (const code of codes) {
            const figures = new Map<number, TerritoryFigure>();
            for (const row of territories) {
                figures.set(
                    row.territoryId,
                    mayReadFact
                        ? await this.figure(ctx, row, code, read)
                        : { reason: 'no analytics right' },
                );
            }
            out.push(
                ...channelRows({
                    metric: code,
                    metricName: kpis[code].name,
                    territories,
                    names,
                    targets,
                    figures,
                }),
            );
        }
        return out;
    }

    private async figure(
        ctx: RequestContext,
        row: { planId: number | null; versionId: number | null },
        code: string,
        read: SplitRead,
    ): Promise<TerritoryFigure> {
        if (row.planId === null || row.versionId === null) {
            return { reason: 'territory without plan' };
        }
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
        if (!top || !version.snapshot?.kpis[code]) return { reason: 'territory without plan' };
        const outcome = (await this.counts.read(ctx, { version, plan, code, lines, read }))(
            top.id as number,
        );
        if (read.budget.exceeded) return { reason: 'fact request too large' };
        return outcome.fact === null
            ? { reason: outcome.reason ?? 'analytics unavailable' }
            : { fact: outcome.fact };
    }

    private async channelNames(
        ctx: RequestContext,
        ids: readonly number[],
    ): Promise<Map<number, string>> {
        const rows = await ctxQueryBounded<{ id: number; name: string }>(
            this.connection,
            ctx,
            `SELECT "id", "name" FROM "sales_channel" WHERE "id" = ANY($1::int[])`,
            [[...new Set(ids)]],
            CHANNEL_CEILING,
        );
        return new Map(rows.map(r => [r.id, r.name]));
    }

    // The counts given to the heads of the territories of a channel, per KPI.
    private async targets(ctx: RequestContext, versionId: number): Promise<Map<string, number>> {
        const rows = await ctxQueryBounded<{ metric: string; channelId: number; amount: string }>(
            this.connection,
            ctx,
            `SELECT a."metric", t."channelId", SUM(a."amount")::text AS "amount"
               FROM "sales_plan_company_assignment" a
               JOIN "territory" t ON t."id" = a."territoryId"
              WHERE a."versionId" = $1
              GROUP BY a."metric", t."channelId"`,
            [versionId],
            ASSIGNMENT_CEILING,
        );
        return new Map(rows.map(r => [`${r.metric}|${r.channelId}`, Number(r.amount)]));
    }
}
