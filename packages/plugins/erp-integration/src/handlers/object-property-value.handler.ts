import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { ErpPropertyValue } from '../entities/erp-property-value.entity';
import { PropertyFacetLinkService } from '../property-facet-link.service';
import { inboundApplied } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

function stringOf(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function memberIdsOf(payload: Record<string, unknown>): string[] | null {
    if (!Array.isArray(payload.propertyValues)) return null;
    return payload.propertyValues.flatMap(row => {
        const id = (row as { propertyValueId?: unknown } | null)?.propertyValueId;
        return typeof id === 'string' && id ? [id] : [];
    });
}

async function applyValue(
    connection: TransactionalConnection,
    links: PropertyFacetLinkService,
    ctx: RequestContext,
    entityId: string,
    payload: Record<string, unknown>,
    multiple: boolean,
): Promise<InboundOutcome> {
    const name = stringOf(payload.description);
    const isActive = payload.isActive === true && payload.isDeleted !== true;
    const memberIds = multiple ? memberIdsOf(payload) : null;
    const propertyId = multiple ? null : stringOf(payload.ownerId) || null;
    const repo = connection.getRepository(ctx, ErpPropertyValue);
    const stored = await repo.findOne({ where: { entityId } });
    const next = { entityId, propertyId, name: name || stored?.name || '', isActive, memberIds };
    if (
        stored &&
        stored.name === next.name &&
        stored.isActive === isActive &&
        stored.propertyId === propertyId &&
        JSON.stringify(stored.memberIds) === JSON.stringify(memberIds)
    ) {
        return inboundApplied();
    }
    await repo.upsert(next, ['entityId']);
    await links.relinkReferencingValue(ctx, entityId);
    return inboundApplied();
}

// Applies `object-property-value`: a value of one property; its name is the facet value.
@Injectable()
export class ObjectPropertyValueStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PropertyFacetLinkService,
    ) {}

    apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        return applyValue(this.connection, this.links, ctx, entityId, payload, false);
    }
}

// Applies `multiple-property-value`: a value that stands for its member values, one facet value each.
@Injectable()
export class MultiplePropertyValueStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PropertyFacetLinkService,
    ) {}

    apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        return applyValue(this.connection, this.links, ctx, entityId, payload, true);
    }
}
