import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { PropertyFacetLinkService } from './property-facet-link.service';
import { LIST_READ_CEILING } from './read-ceilings';
import { loggerCtx } from './types';

export const RELINK_BATCH_SIZE = 200;

interface QueueRow {
    id: number;
    ownerId: string;
    updatedAt: Date;
}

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
        const rows = await ctxQuery<QueueRow[]>(
            this.connection,
            ctx,
            // unbounded-ok: the LIMIT is the batch size
            `SELECT id, "ownerId", "updatedAt" FROM erp_property_relink_queue ORDER BY id LIMIT $1`,
            [limit],
        );
        let done = 0;
        for (const row of rows) {
            try {
                await this.links.relinkOwner(ctx, row.ownerId);
                // A re-queue during the relink bumps updatedAt, so that row stays queued.
                await ctxQuery(
                    this.connection,
                    ctx,
                    `DELETE FROM erp_property_relink_queue WHERE id = $1 AND "updatedAt" = $2`,
                    [row.id, row.updatedAt],
                );
                done += 1;
            } catch (error) {
                Logger.warn(
                    `property relink of ${row.ownerId} failed: ${String(error)}`,
                    loggerCtx,
                );
            }
        }
        return done;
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
             ON CONFLICT ("ownerId") DO UPDATE SET "updatedAt" = now()`,
            [JSON.stringify([ref])],
        );
    }
}
