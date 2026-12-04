import { Injectable } from '@nestjs/common';
import {
    Administrator,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { TerritoryCompositionService } from '@mivend/plugin-territories';
import { findBounded, QueryTooLargeError } from 'shared';

import { splitRetake } from './composition-drop';
import { compositionChanged } from './composition-errors';
import { frozenCustomers, sameComposition } from './composition-rules';
import type { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { LineDraft } from './line-tree';
import { MAX_FROZEN_MEMBER_IDS } from './kpi-rules';
import { PlanRangeFreezeService, type FreezeScope } from './plan-range-freeze.service';
import {
    reconcileTerritoryLines,
    territoryLines,
    type PlanComposition,
} from './territory-plan-lines';
import { PLAN_LINE_CEILING, type FrozenSet, type PlanSnapshot } from './types';

export interface ComposedTerritory {
    composition: PlanComposition;
    snapshot: Required<
        Pick<PlanSnapshot, 'territory' | 'head' | 'assignee' | 'members' | 'composedOn'>
    >;
}

export const todayIso = (): string => new Date().toISOString().slice(0, 10);

const storedIds = (sets: Record<string, FrozenSet>): number =>
    Object.values(sets).reduce(
        (total, set) => total + set.runs.reduce((sum, run) => sum + run.members.length, 0),
        0,
    );

// A territory plan takes its department, manager line and customer lines from the territory composition on a day.
@Injectable()
export class SalesPlanTerritoryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly territories: TerritoryCompositionService,
        private readonly ranges: PlanRangeFreezeService,
    ) {}

    async compose(
        ctx: RequestContext,
        territoryId: number,
        day: string,
        metrics: readonly string[],
        sets: Record<string, FrozenSet>,
    ): Promise<ComposedTerritory> {
        let found;
        try {
            found = await this.territories.on(ctx, territoryId, day);
        } catch (error) {
            if (error instanceof QueryTooLargeError) throw tooLarge();
            throw error;
        }
        if (found.memberErpIds.length * metrics.length + 2 * metrics.length > PLAN_LINE_CEILING) {
            throw tooLarge();
        }
        if (found.memberErpIds.length + storedIds(sets) > MAX_FROZEN_MEMBER_IDS) throw tooLarge();
        const erpId = found.assigneeAdministratorId
            ? await this.erpIdOf(ctx, found.assigneeAdministratorId)
            : null;
        const headErpId = await this.erpIdOf(ctx, found.headAdministratorId);
        return {
            composition: {
                departmentErpId: found.departmentErpId,
                headErpId,
                assigneeErpId: erpId,
                memberErpIds: found.memberErpIds,
            },
            snapshot: {
                territory: { id: found.territoryId, name: found.name, channel: found.channelName },
                head: { administratorId: found.headAdministratorId, erpId: headErpId },
                assignee: found.assigneeAdministratorId
                    ? { administratorId: found.assigneeAdministratorId, erpId }
                    : null,
                members: found.memberErpIds,
                composedOn: day,
            },
        };
    }

    linesFor(metrics: readonly string[], composed: ComposedTerritory): LineDraft[] {
        return territoryLines(metrics, composed.composition);
    }

    // A revision or a refresh re-takes the composition on its own day; the amounts of lines that stay are kept.
    async retake(
        ctx: RequestContext,
        plan: SalesPlan,
        source: PlanSnapshot,
        lines: readonly LineDraft[],
    ): Promise<{ snapshot: PlanSnapshot; lines: LineDraft[]; dropped: LineDraft[] }> {
        const metrics = Object.keys(source.kpis);
        const today = todayIso();
        const day = today > plan.periodStart ? today : plan.periodStart;
        const composed = await this.compose(
            ctx,
            plan.territoryId as number,
            day,
            metrics,
            source.sets,
        );
        return {
            snapshot: { ...source, ...composed.snapshot },
            ...splitRetake(lines, reconcileTerritoryLines(lines, metrics, composed.composition)),
        };
    }

    // In the transaction that composed the snapshot, so the channel lock is still held.
    async freezeRanges(
        ctx: RequestContext,
        plan: SalesPlan,
        versionId: number,
        snapshot: PlanSnapshot,
        lines: ReadonlyArray<{ kind: string; subjectId: string }>,
    ): Promise<void> {
        await this.ranges.capture(ctx, versionId, freezeScope(plan, snapshot, lines));
    }

    async dropRanges(ctx: RequestContext, versionId: number): Promise<void> {
        await this.ranges.drop(ctx, versionId);
    }

    // Under the plan lock: takes the channel lock and refuses a draft whose frozen composition is not the live one.
    async assertUnchanged(
        ctx: RequestContext,
        plan: SalesPlan,
        version: SalesPlanVersion,
    ): Promise<void> {
        const snapshot = version.snapshot;
        if (plan.territoryId === null || !snapshot?.composedOn) return;
        const live = await this.compose(
            ctx,
            plan.territoryId,
            snapshot.composedOn,
            Object.keys(snapshot.kpis),
            snapshot.sets,
        );
        const customerLines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: version.id as number, kind: 'customer' } },
            PLAN_LINE_CEILING,
        );
        const same =
            sameComposition(snapshot, live.snapshot) &&
            (await this.ranges.matches(
                ctx,
                version.id as number,
                freezeScope(plan, snapshot, customerLines),
            ));
        if (!same) throw compositionChanged();
    }

    private async erpIdOf(ctx: RequestContext, administratorId: string): Promise<string | null> {
        const person = await this.connection
            .getRepository(ctx, Administrator)
            .findOneBy({ id: administratorId });
        return (person?.customFields as { erpId?: string | null } | undefined)?.erpId ?? null;
    }
}

const freezeScope = (
    plan: SalesPlan,
    snapshot: PlanSnapshot,
    lines: ReadonlyArray<{ kind: string; subjectId: string }>,
): FreezeScope => ({
    territoryId: plan.territoryId as number,
    customers: frozenCustomers(snapshot, lines),
    period: { from: plan.periodStart, to: plan.periodEnd },
});

const tooLarge = (): UserInputError =>
    new UserInputError('The territory is too large for a plan of these KPIs');
