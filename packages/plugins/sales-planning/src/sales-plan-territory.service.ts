import { Injectable } from '@nestjs/common';
import {
    Administrator,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { TerritoryCompositionService, todayIso } from '@mivend/plugin-territories';
import { findBounded, QueryTooLargeError } from 'shared';

import { splitRetake } from './composition-drop';
import { compositionChanged } from './composition-errors';
import { frozenPartners, sameComposition } from './composition-rules';
import type { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { countMetricsOf } from './count-kpi';
import type { LineDraft } from './line-tree';
import { MAX_FROZEN_MEMBER_IDS, frozenSetIds } from './kpi-rules';
import { PlanRangeFreezeService, type FreezeScope } from './plan-range-freeze.service';
import {
    reconcileTerritoryLines,
    territoryLines,
    type PlanComposition,
} from './territory-plan-lines';
import { PLAN_LINE_CEILING, type FrozenKpi, type FrozenSet, type PlanSnapshot } from './types';

export interface ComposedTerritory {
    composition: PlanComposition;
    snapshot: Required<
        Pick<PlanSnapshot, 'territory' | 'head' | 'assignee' | 'members' | 'composedOn'>
    >;
}

// A territory plan takes its department, manager line and partner lines from the territory composition on a day.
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
        kpis: Readonly<Record<string, FrozenKpi>>,
        sets: Record<string, FrozenSet>,
        periodStart = day,
    ): Promise<ComposedTerritory> {
        let found;
        try {
            found = await this.territories.on(ctx, territoryId, day, periodStart);
        } catch (error) {
            if (error instanceof QueryTooLargeError) throw tooLarge();
            throw error;
        }
        const metrics = Object.keys(kpis).length;
        const perMember = metrics - countMetricsOf(kpis).size;
        if (found.memberPartnerUuids.length * perMember + 2 * metrics > PLAN_LINE_CEILING) {
            throw tooLarge();
        }
        if (found.memberPartnerUuids.length + frozenSetIds(sets) > MAX_FROZEN_MEMBER_IDS)
            throw tooLarge();
        const erpId = found.assigneeAdministratorId
            ? await this.erpIdOf(ctx, found.assigneeAdministratorId)
            : null;
        const headErpId = await this.erpIdOf(ctx, found.headAdministratorId);
        return {
            composition: {
                departmentErpId: found.departmentErpId,
                headErpId,
                assigneeErpId: erpId,
                memberPartnerUuids: found.memberPartnerUuids,
            },
            snapshot: {
                territory: { id: found.territoryId, name: found.name, channel: found.channelName },
                head: { administratorId: found.headAdministratorId, erpId: headErpId },
                assignee: found.assigneeAdministratorId
                    ? { administratorId: found.assigneeAdministratorId, erpId }
                    : null,
                members: found.memberPartnerUuids,
                composedOn: day,
            },
        };
    }

    linesFor(kpis: Readonly<Record<string, FrozenKpi>>, composed: ComposedTerritory): LineDraft[] {
        return territoryLines(Object.keys(kpis), withCounts(composed, kpis));
    }

    // A revision or a refresh re-takes the composition on its own day; the amounts of lines that stay are kept.
    async retake(
        ctx: RequestContext,
        plan: SalesPlan,
        source: PlanSnapshot,
        lines: readonly LineDraft[],
    ): Promise<{ snapshot: PlanSnapshot; lines: LineDraft[]; dropped: LineDraft[] }> {
        const today = todayIso();
        const day = today > plan.periodStart ? today : plan.periodStart;
        const composed = await this.compose(
            ctx,
            plan.territoryId as number,
            day,
            source.kpis,
            source.sets,
            plan.periodStart,
        );
        return {
            snapshot: { ...source, ...composed.snapshot },
            ...splitRetake(
                lines,
                reconcileTerritoryLines(
                    lines,
                    Object.keys(source.kpis),
                    withCounts(composed, source.kpis),
                ),
            ),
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
            snapshot.kpis,
            snapshot.sets,
            plan.periodStart,
        );
        const partnerLines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: version.id as number, kind: 'partner' } },
            PLAN_LINE_CEILING,
        );
        const same =
            sameComposition(snapshot, live.snapshot) &&
            (await this.ranges.matches(
                ctx,
                version.id as number,
                freezeScope(plan, snapshot, partnerLines),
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

const withCounts = (
    composed: ComposedTerritory,
    kpis: Readonly<Record<string, FrozenKpi>>,
): PlanComposition => ({ ...composed.composition, countMetrics: countMetricsOf(kpis) });

const freezeScope = (
    plan: SalesPlan,
    snapshot: PlanSnapshot,
    lines: ReadonlyArray<{ kind: string; subjectId: string }>,
): FreezeScope => ({
    territoryId: plan.territoryId as number,
    partners: frozenPartners(snapshot, lines),
    period: { from: plan.periodStart, to: plan.periodEnd },
});

const tooLarge = (): UserInputError =>
    new UserInputError('The territory is too large for a plan of these KPIs');
