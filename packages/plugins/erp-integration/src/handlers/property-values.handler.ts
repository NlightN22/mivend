import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { ErpPropertyValueSet } from '../entities/erp-property-value-set.entity';
import { PropertyFacetLinkService } from '../property-facet-link.service';
import { PropertyTypedValueService } from '../property-typed-value.service';
import { toTypedRows } from '../typed-value-rows';
import { toSetRows } from '../property-facet-resolver';
import { inboundApplied } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

// The ERP's own metadata path of the product catalog (a contract value, not a project name).
const PRODUCT_OWNER_TYPE = 'Справочник.Номенклатура';

// Applies `property-values` (key = owner id): a product's catalog rows replace the stored set and its
// characteristic facet values are relinked;
// its number, string and boolean rows replace the typed rows. A tombstone, an empty set or another owner type keeps nothing.
@Injectable()
export class PropertyValuesStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PropertyFacetLinkService,
        private readonly typed: PropertyTypedValueService,
    ) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const ownerType = (payload.owner as { type?: unknown } | undefined)?.type;
        const repo = this.connection.getRepository(ctx, ErpPropertyValueSet);
        if (typeof ownerType === 'string' && ownerType !== PRODUCT_OWNER_TYPE) {
            await repo.delete({ ownerId: entityId });
            await this.typed.replaceOwner(ctx, entityId, []);
            return inboundApplied();
        }
        const rows = payload.isDeleted === true ? [] : toSetRows(payload.rows);
        if (rows.length === 0) await repo.delete({ ownerId: entityId });
        else
            await repo.upsert({ ownerId: entityId, ownerType: PRODUCT_OWNER_TYPE, rows }, [
                'ownerId',
            ]);
        const typedRows = payload.isDeleted === true ? [] : toTypedRows(payload.rows);
        await this.typed.replaceOwner(ctx, entityId, typedRows);
        await this.links.relinkOwner(ctx, entityId);
        return inboundApplied();
    }
}
