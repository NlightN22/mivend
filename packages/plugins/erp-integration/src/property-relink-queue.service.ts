import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { ErpPropertyRelinkQueue } from './entities/erp-property-relink-queue.entity';
import { PropertyFacetLinkService } from './property-facet-link.service';
import { LIST_READ_CEILING } from './read-ceilings';
import { loggerCtx } from './types';

export const RELINK_BATCH_SIZE = 200;
const MAX_QUIET_ATTEMPTS = 10;

// A definition change only records which owners to recompute (one set-based statement); the
// scheduled drain recomputes them in batches, so a popular value never blocks an inbox row.
@Injectable()
export class PropertyRelinkQueueService {
    constructor(
        private connection: TransactionalConnection,
        private links: PropertyFacetLinkService,
    ) {}

    async enqueueProperty(ctx: RequestContext, propertyId: string): Promise<void> {
        await this.enqueueReferencing(ctx, { propertyId });
    }

    // A value is mentioned by sets directly and through the multiple values it is a member of.
    async enqueueValue(ctx: RequestContext, valueId: string): Promise<void> {
        const multiples = await this.multiplesContaining(ctx, valueId);
        for (const id of [valueId, ...multiples])
            await this.enqueueReferencing(ctx, { valueId: id });
    }

    async drain(ctx: RequestContext, limit = RELINK_BATCH_SIZE): Promise<number> {
        const rows = await this.connection
            .getRepository(ctx, ErpPropertyRelinkQueue)
            .createQueryBuilder('q')
            .where('q.nextAttemptAt <= now()')
            .orderBy('q.nextAttemptAt', 'ASC')
            .addOrderBy('q.id', 'ASC')
            .take(limit)
            .getMany();
        let done = 0;
        for (const row of rows) {
            try {
                await this.links.relinkOwner(ctx, row.ownerId);
                // A re-queue during the relink bumps the version, so that row stays queued.
                await ctxQuery(
                    this.connection,
                    ctx,
                    `DELETE FROM erp_property_relink_queue WHERE id = $1 AND version = $2`,
                    [row.id, row.version],
                );
                done += 1;
            } catch (error) {
                await this.backOff(ctx, row.id, row.ownerId, error);
            }
        }
        return done;
    }

    // A failing owner waits attempts^2 minutes (at most 6 hours) so it never starves the rest.
    private async backOff(
        ctx: RequestContext,
        id: ID,
        ownerId: string,
        error: unknown,
    ): Promise<void> {
        const [row] = await ctxQuery<Array<{ attempts: number }>>(
            this.connection,
            ctx,
            `UPDATE erp_property_relink_queue
                SET attempts = attempts + 1,
                    "nextAttemptAt" = now() + LEAST(power(attempts + 1, 2), 360) * interval '1 minute'
              WHERE id = $1 RETURNING attempts`,
            [id],
        );
        const attempts = row?.attempts ?? 0;
        const message = `property relink of ${ownerId} failed (attempt ${attempts}): ${String(error)}`;
        if (attempts >= MAX_QUIET_ATTEMPTS) Logger.error(message, loggerCtx);
        else Logger.warn(message, loggerCtx);
    }

    private async multiplesContaining(ctx: RequestContext, valueId: string): Promise<string[]> {
        const rows = await ctxQueryBounded<{ entityId: string }>(
            this.connection,
            ctx,
            `SELECT "entityId" FROM erp_property_value WHERE "memberIds" @> $1::jsonb`,
            [JSON.stringify([valueId])],
            LIST_READ_CEILING,
        );
        return rows.map(r => r.entityId);
    }

    private async enqueueReferencing(
        ctx: RequestContext,
        ref: { propertyId: string } | { valueId: string },
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO erp_property_relink_queue ("ownerId")
             SELECT s."ownerId" FROM erp_property_value_set s WHERE s.rows @> $1::jsonb
             ON CONFLICT ("ownerId") DO UPDATE
               SET version = erp_property_relink_queue.version + 1, "updatedAt" = now(),
                   attempts = 0, "nextAttemptAt" = now()`,
            [JSON.stringify([ref])],
        );
    }
}
