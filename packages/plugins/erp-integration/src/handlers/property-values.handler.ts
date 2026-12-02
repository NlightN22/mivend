import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { ErpPropertyValueSet } from '../entities/erp-property-value-set.entity';
import { PropertyFacetLinkService } from '../property-facet-link.service';
import { toSetRows } from '../property-facet-resolver';
import { inboundApplied } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

// The ERP's own metadata path of the product catalog (a contract value, not a project name).
const PRODUCT_OWNER_TYPE = 'Справочник.Номенклатура';

// Applies `property-values` (key = owner id): the whole set replaces the stored one, then the
// owner's characteristic facet values are linked. An empty set or a tombstone clears them.
@Injectable()
export class PropertyValuesStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PropertyFacetLinkService,
    ) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const ownerType = (payload.owner as { type?: unknown } | undefined)?.type;
        const rows = payload.isDeleted === true ? [] : toSetRows(payload.rows);
        const repo = this.connection.getRepository(ctx, ErpPropertyValueSet);
        await repo.upsert(
            {
                ownerId: entityId,
                ownerType: typeof ownerType === 'string' ? ownerType : null,
                rows,
            },
            ['ownerId'],
        );
        if (typeof ownerType === 'string' && ownerType !== PRODUCT_OWNER_TYPE)
            return inboundApplied();
        await this.links.relinkOwner(ctx, entityId);
        return inboundApplied();
    }
}
