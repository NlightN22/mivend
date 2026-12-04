import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { todayIso } from './date-rules';
import { nextBoundary } from './effective-date.rules';
import type { Territory } from './entities/territory.entity';
import { PlanPeriodPort } from './plan-period.port';

const AFFECTED_CEILING = 10_000;

// The one place that dates a territory change: writers never take a day from the caller.
@Injectable()
export class EffectiveDateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: PlanPeriodPort,
    ) {}

    // Immediate changes: a first assignment, closing an inactive customer, a change of assignee.
    today(): string {
        return todayIso();
    }

    // The first day no approved running plan of these territories covers.
    async boundary(ctx: RequestContext, territoryIds: readonly number[]): Promise<string> {
        const today = todayIso();
        return nextBoundary(today, await this.plans.latestApprovedEnd(ctx, territoryIds, today));
    }

    // A product change also moves range out of the primary plans of the customers; null = all current members.
    async productBoundary(
        ctx: RequestContext,
        territory: Pick<Territory, 'id' | 'channelId'>,
        counterpartyIds: readonly number[] | null,
    ): Promise<string> {
        const territoryId = Number(territory.id);
        const rows = await ctxQueryBounded<{ territoryId: number }>(
            this.connection,
            ctx,
            `SELECT DISTINCT m."territoryId" FROM "territory_member" m
             WHERE m."channelId" = $1 AND m."kind" = 'primary'
               AND (m."validTo" IS NULL OR m."validTo" > $2::date)
               AND m."counterpartyId" IN (${
                   counterpartyIds
                       ? 'SELECT unnest($3::int[])'
                       : `SELECT p."counterpartyId" FROM "territory_member" p WHERE p."territoryId" = $3
                          AND (p."validTo" IS NULL OR p."validTo" > $2::date)`
               })`,
            [territory.channelId, todayIso(), counterpartyIds ? [...counterpartyIds] : territoryId],
            AFFECTED_CEILING,
        );
        return this.boundary(ctx, [territoryId, ...rows.map(row => row.territoryId)]);
    }
}
