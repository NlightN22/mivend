import { Injectable } from '@nestjs/common';
import {
    Administrator,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { TerritoryCompositionService } from '@mivend/plugin-territories';
import { QueryTooLargeError } from 'shared';

import type { LineDraft } from './line-tree';
import { MAX_FROZEN_MEMBER_IDS } from './kpi-rules';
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

    // A revision re-takes the composition on its own date; the amounts of lines that stay are kept.
    async revise(
        ctx: RequestContext,
        territoryId: number,
        source: PlanSnapshot,
        lines: readonly LineDraft[],
    ): Promise<{ snapshot: PlanSnapshot; lines: LineDraft[] }> {
        const metrics = Object.keys(source.kpis);
        const composed = await this.compose(ctx, territoryId, todayIso(), metrics, source.sets);
        return {
            snapshot: { ...source, ...composed.snapshot },
            lines: reconcileTerritoryLines(lines, metrics, composed.composition),
        };
    }

    private async erpIdOf(ctx: RequestContext, administratorId: string): Promise<string | null> {
        const person = await this.connection
            .getRepository(ctx, Administrator)
            .findOneBy({ id: administratorId });
        return (person?.customFields as { erpId?: string | null } | undefined)?.erpId ?? null;
    }
}

const tooLarge = (): UserInputError =>
    new UserInputError('The territory is too large for a plan of these KPIs');
