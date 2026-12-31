import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded, MAX_TAKE } from 'shared';

import { monthlyPlans, shownVersion, versionLines } from './cycle-window-plans';
import { windowProgress, type ProgressRow } from './cycle-window-rules';
import type { CycleWindowDto } from './cycle-window.service';
import { SalesPartnerCycleWindow } from './entities/sales-partner-cycle-window.entity';
import { SalesPartnerCycleWindowMonth } from './entities/sales-partner-cycle-window-month.entity';
import { lineAccess, readsWholePlan } from './line-scope';
import { SalesPlanFactService } from './sales-plan-fact.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';

export interface CycleWindowProgressDto {
    window: CycleWindowDto;
    target: number;
    months: ProgressRow[];
}

// A window shows only to a caller who sees the partner line of one of its months; never through the partner alone.
@Injectable()
export class CycleWindowReadService {
    private readonly logger = new Logger(CycleWindowReadService.name);

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly facts: SalesPlanFactService,
    ) {}

    async list(
        ctx: RequestContext,
        filter: { territoryId?: number; partnerId?: string },
    ): Promise<CycleWindowDto[]> {
        const windows = await findBounded(
            this.connection.getRepository(ctx, SalesPartnerCycleWindow),
            {
                where: {
                    ...(filter.territoryId !== undefined && { territoryId: filter.territoryId }),
                    ...(filter.partnerId !== undefined && { partnerUuid: filter.partnerId }),
                },
                order: { id: 'ASC' },
            },
            MAX_TAKE,
        );
        const result: CycleWindowDto[] = [];
        for (const window of windows) {
            const dto = await this.visibleDto(ctx, window);
            if (dto) result.push(dto);
        }
        return result;
    }

    async progress(
        ctx: RequestContext,
        uuid: string,
        mayRead: boolean,
    ): Promise<CycleWindowProgressDto | null> {
        const window = await this.connection
            .getRepository(ctx, SalesPartnerCycleWindow)
            .findOneBy({ uuid });
        const dto = window ? await this.visibleDto(ctx, window) : null;
        if (!window || !dto) return null;
        const plans = await monthlyPlans(
            this.connection,
            ctx,
            window.territoryId,
            dto.months.map(m => m.month),
        );
        const months = [];
        for (const { month, amount } of dto.months) {
            months.push({
                month,
                plan: amount,
                fact: await this.monthFact(ctx, plans.get(month), window, mayRead),
            });
        }
        return { window: dto, target: window.target, months: windowProgress(months) };
    }

    private async monthFact(
        ctx: RequestContext,
        plan: Awaited<ReturnType<typeof monthlyPlans>> extends Map<string, infer P>
            ? P | undefined
            : never,
        window: SalesPartnerCycleWindow,
        mayRead: boolean,
    ): Promise<number | null> {
        if (!plan) return null;
        const version = await shownVersion(this.connection, ctx, plan);
        if (!version) return null;
        const lines = await versionLines(this.connection, ctx, version.id as number);
        const line = lines.find(
            l =>
                l.kind === 'partner' &&
                l.subjectId === window.partnerUuid &&
                l.metric === window.metric,
        );
        if (!line) return null;
        try {
            const dto = await this.facts.fact(ctx, version.id as number, null, mayRead, [
                line.id as number,
            ]);
            return dto.rows.find(row => row.lineId === String(line.id))?.fact ?? null;
        } catch (error) {
            this.logger.warn(
                `Fact of window ${window.uuid} month ${plan.periodStart} unavailable: ${String(error)}`,
            );
            return null;
        }
    }

    private async visibleDto(
        ctx: RequestContext,
        window: SalesPartnerCycleWindow,
    ): Promise<CycleWindowDto | null> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPartnerCycleWindowMonth),
            { where: { windowId: window.id as number }, order: { month: 'ASC' } },
            12,
        );
        const scope = await this.scopes.resolve(ctx);
        const plans = await monthlyPlans(
            this.connection,
            ctx,
            window.territoryId,
            rows.map(r => r.month),
        );
        for (const plan of plans.values()) {
            const version = await shownVersion(this.connection, ctx, plan);
            if (!version) continue;
            const lines = await versionLines(this.connection, ctx, version.id as number);
            const line = lines.find(
                l =>
                    l.kind === 'partner' &&
                    l.subjectId === window.partnerUuid &&
                    l.metric === window.metric,
            );
            if (!line) continue;
            const access = accessOf(scope, plan);
            const seen = lineAccess(
                lines.map(l => ({
                    id: l.id as number,
                    parentLineId: l.parentLineId,
                    kind: l.kind,
                    subjectId: l.subjectId,
                })),
                access,
            ).visible;
            if (readsWholePlan(access) || seen.has(line.id as number)) {
                return {
                    id: window.uuid,
                    territoryId: window.territoryId,
                    partnerId: window.partnerUuid,
                    metric: window.metric,
                    startMonth: window.startMonth,
                    endMonth: window.endMonth,
                    target: window.target,
                    method: window.method,
                    expectedMonth: window.expectedMonth,
                    months: rows.map(r => ({ month: r.month, amount: r.amount })),
                };
            }
        }
        return null;
    }
}
