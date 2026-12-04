import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { PlanPeriodPort } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

// Tells territories how far the approved plans of today reach: nothing inside that period may change.
@Injectable()
export class SalesPlanPeriodSourceService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: PlanPeriodPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register({
            latestApprovedEnd: (ctx, territoryIds, day) =>
                this.latestApprovedEnd(ctx, territoryIds, day),
        });
    }

    async latestApprovedEnd(
        ctx: RequestContext,
        territoryIds: readonly number[],
        day: string,
    ): Promise<string | null> {
        const [row] = await ctxQueryBounded<{ end: string | null }>(
            this.connection,
            ctx,
            `SELECT max("periodEnd")::text AS "end" FROM "sales_plan"
             WHERE "territoryId" = ANY($1::int[]) AND "effectiveVersionId" IS NOT NULL
               AND "periodStart" <= $2::date AND "periodEnd" >= $2::date`,
            [[...territoryIds], day],
            1,
        );
        return row?.end ?? null;
    }
}
