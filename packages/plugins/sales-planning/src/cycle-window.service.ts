import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { TerritoryReadService } from '@mivend/plugin-territories';
import { AllocationHistoryService } from './allocation-history.service';
import { allocationRefusal, asRefusal, HISTORY_UNAVAILABLE } from './allocation-errors';
import { assertMayPlanTerritory } from './cycle-window-territory';
import { applySpreadToDrafts } from './cycle-window-apply';
import {
    CycleWindowError,
    monthsBetween,
    sameMonthLastYear,
    spreadWindow,
} from './cycle-window-rules';
import { monthlyPlans, shownVersion, versionLines } from './cycle-window-plans';
import {
    SalesPartnerCycleWindow,
    type CycleMethod,
} from './entities/sales-partner-cycle-window.entity';
import { SalesPartnerCycleWindowMonth } from './entities/sales-partner-cycle-window-month.entity';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';
import { SalesPlanScopeService, type PlanScope } from './sales-plan-scope.service';

export interface CycleWindowInput {
    id?: string;
    territoryId: number;
    partnerId: string;
    metric: string;
    startMonth: string;
    endMonth: string;
    target: number;
    method: CycleMethod;
    expectedMonth?: string | null;
}

export interface CycleWindowDto {
    id: string;
    territoryId: number;
    partnerId: string;
    metric: string;
    startMonth: string;
    endMonth: string;
    target: number;
    method: CycleMethod;
    expectedMonth: string | null;
    months: Array<{ month: string; amount: number }>;
}

export const cycleWindowLockKey = (partnerUuid: string, metric: string): string =>
    `cycle-window:${partnerUuid}:${metric}`;

// Windows are written under one lock per partner and KPI, then the month drafts under their plan locks.
@Injectable()
export class CycleWindowService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly partners: SalesPlanPartnerAccessService,
        private readonly history: AllocationHistoryService,
        private readonly territories: TerritoryReadService,
    ) {}

    async upsert(ctx: RequestContext, input: CycleWindowInput): Promise<CycleWindowDto> {
        try {
            return await this.write(ctx, input);
        } catch (error) {
            if (error instanceof CycleWindowError) throw allocationRefusal(error.code, error.code);
            throw asRefusal(error);
        }
    }

    private async write(ctx: RequestContext, input: CycleWindowInput): Promise<CycleWindowDto> {
        const months = monthsBetween(input.startMonth, input.endMonth);
        const scope = await this.scopes.resolve(ctx);
        await assertMayPlanTerritory(this.territories, ctx, scope, input.territoryId);
        if (input.id) await this.ownWindow(ctx, scope, input.id);
        await this.partners.assertVisible(ctx, [input.partnerId]);
        const history =
            input.method === 'history' ? await this.historyOf(ctx, input, months) : undefined;
        const spread = spreadWindow({
            months,
            target: input.target,
            method: input.method,
            expectedMonth: input.expectedMonth ?? null,
            history,
        });
        const key = {
            territoryId: input.territoryId,
            partnerUuid: input.partnerId,
            metric: input.metric,
        };
        const rows = months.map(month => ({ month, amount: spread.get(month) as number }));
        const saved = await withAggregateLock(
            this.connection,
            ctx,
            cycleWindowLockKey(input.partnerId, input.metric),
            async txCtx => {
                const window = await this.upsertRows(txCtx, input, rows);
                await applySpreadToDrafts(this.connection, txCtx, scope, key, rows);
                return window;
            },
        );
        return this.toDto(saved, rows);
    }

    private async upsertRows(
        ctx: RequestContext,
        input: CycleWindowInput,
        rows: ReadonlyArray<{ month: string; amount: number }>,
    ): Promise<SalesPartnerCycleWindow> {
        const windows = this.connection.getRepository(ctx, SalesPartnerCycleWindow);
        const monthRepo = this.connection.getRepository(ctx, SalesPartnerCycleWindowMonth);
        const existing = input.id ? await windows.findOneBy({ uuid: input.id }) : null;
        if (input.id && !existing) throw new EntityNotFoundError('CycleWindow', input.id);
        if (
            existing &&
            (existing.territoryId !== input.territoryId ||
                existing.partnerUuid !== input.partnerId ||
                existing.metric !== input.metric)
        ) {
            throw new CycleWindowError('CYCLE_WINDOW_RANGE');
        }
        const taken = await findBounded(
            monthRepo,
            {
                where: {
                    territoryId: input.territoryId,
                    partnerUuid: input.partnerId,
                    metric: input.metric,
                    month: In(rows.map(row => row.month)),
                },
            },
            12,
        );
        if (taken.some(row => row.windowId !== existing?.id)) {
            throw new CycleWindowError('CYCLE_WINDOW_OVERLAP');
        }
        const window = existing ?? new SalesPartnerCycleWindow();
        Object.assign(window, {
            territoryId: input.territoryId,
            partnerUuid: input.partnerId,
            metric: input.metric,
            startMonth: input.startMonth,
            endMonth: input.endMonth,
            target: input.target,
            method: input.method,
            expectedMonth: input.method === 'expected' ? (input.expectedMonth ?? null) : null,
            createdByAdministratorId:
                existing?.createdByAdministratorId ?? String(ctx.activeUserId),
        });
        const saved = await windows.save(window);
        if (existing) await monthRepo.delete({ windowId: saved.id as number });
        await monthRepo.insert(
            rows.map(row => ({
                windowId: saved.id as number,
                territoryId: input.territoryId,
                partnerUuid: input.partnerId,
                metric: input.metric,
                month: row.month,
                amount: row.amount,
            })),
        );
        return saved;
    }

    async remove(ctx: RequestContext, uuid: string): Promise<boolean> {
        const window = await this.connection
            .getRepository(ctx, SalesPartnerCycleWindow)
            .findOneBy({ uuid });
        if (!window) return false;
        await this.ownWindow(ctx, await this.scopes.resolve(ctx), uuid);
        await this.partners.assertVisible(ctx, [window.partnerUuid]);
        await withAggregateLock(
            this.connection,
            ctx,
            cycleWindowLockKey(window.partnerUuid, window.metric),
            async txCtx => {
                await this.connection
                    .getRepository(txCtx, SalesPartnerCycleWindowMonth)
                    .delete({ windowId: window.id as number });
                await this.connection
                    .getRepository(txCtx, SalesPartnerCycleWindow)
                    .delete({ id: window.id });
            },
        );
        return true;
    }

    // A window outside the caller's territories is not found for the caller.
    private async ownWindow(ctx: RequestContext, scope: PlanScope, uuid: string): Promise<void> {
        const window = await this.connection
            .getRepository(ctx, SalesPartnerCycleWindow)
            .findOneBy({ uuid });
        if (!window) throw new EntityNotFoundError('CycleWindow', uuid);
        try {
            await assertMayPlanTerritory(this.territories, ctx, scope, window.territoryId);
        } catch (error) {
            if (error instanceof ForbiddenError) throw new EntityNotFoundError('CycleWindow', uuid);
            throw error;
        }
    }

    private async historyOf(
        ctx: RequestContext,
        input: CycleWindowInput,
        months: readonly string[],
    ): Promise<Map<string, number>> {
        const plans = await monthlyPlans(this.connection, ctx, input.territoryId, months);
        for (const plan of plans.values()) {
            const version = await shownVersion(this.connection, ctx, plan);
            if (!version) continue;
            const lines = await versionLines(this.connection, ctx, version.id as number);
            const line = lines.find(
                l =>
                    l.kind === 'partner' &&
                    l.subjectId === input.partnerId &&
                    l.metric === input.metric,
            );
            if (!line) continue;
            const result = new Map<string, number>();
            for (const month of months) {
                const { from, to } = sameMonthLastYear(month);
                const figures = await this.history.figures(ctx, {
                    version,
                    plan,
                    metric: input.metric,
                    lines: [line],
                    childIds: [line.id as number],
                    basis: version.basis,
                    from,
                    to,
                    mayReadFact: true,
                });
                result.set(month, figures.get(line.id as number) ?? 0);
            }
            return result;
        }
        throw allocationRefusal(
            HISTORY_UNAVAILABLE,
            'History needs a month plan with a line of the partner',
        );
    }

    toDto(
        window: SalesPartnerCycleWindow,
        rows: ReadonlyArray<{ month: string; amount: number }>,
    ): CycleWindowDto {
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
            months: [...rows],
        };
    }
}
