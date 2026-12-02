import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { ErpProperty } from '../entities/erp-property.entity';
import { PropertyRelinkQueueService } from '../property-relink-queue.service';
import { inboundApplied } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

// Applies `object-property`: the property name is the facet key, so a change queues its owners for a relink.
@Injectable()
export class ObjectPropertyStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PropertyRelinkQueueService,
    ) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const name = typeof payload.description === 'string' ? payload.description.trim() : '';
        const isActive = payload.isActive === true && payload.isDeleted !== true;
        const repo = this.connection.getRepository(ctx, ErpProperty);
        const stored = await repo.findOne({ where: { entityId } });
        if (stored && stored.name === (name || stored.name) && stored.isActive === isActive) {
            return inboundApplied();
        }
        await repo.upsert({ entityId, name: name || stored?.name || '', isActive }, ['entityId']);
        await this.links.enqueueProperty(ctx, entityId);
        return inboundApplied();
    }
}
