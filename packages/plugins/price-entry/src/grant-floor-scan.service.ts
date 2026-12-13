import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { FloorPriceService } from './floor-price.service';
import { classifyFloorLines, MAX_FLOOR_LINES, type GrantFloorLine } from './grant-floor-scan';
import { PriceEntryService } from './price-entry.service';

const MAX_SCOPE_VARIANTS = 5000;

export interface GrantFloorScope {
    priceTypeCode: string;
    facetCode: string;
    facetValueCode: string;
    percent: number;
}

export type GrantFloorScan =
    | { outcome: 'ok'; lines: GrantFloorLine[] }
    | { outcome: 'too-many'; limit: number };

// The positions of a facet value that a percent grant would sell under the floor (or without a floor); the whole assortment is not a scope for this.
@Injectable()
export class GrantFloorScanService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly floors: FloorPriceService,
        private readonly prices: PriceEntryService,
    ) {}

    async scan(ctx: RequestContext, scope: GrantFloorScope): Promise<GrantFloorScan> {
        const variantIds = await this.variantsOf(ctx, scope);
        if (variantIds.length > MAX_SCOPE_VARIANTS)
            return { outcome: 'too-many', limit: MAX_FLOOR_LINES };
        const references = await this.prices.getForVariants(ctx, variantIds, scope.priceTypeCode);
        const details = await this.floors.detailsForVariants(ctx, variantIds);
        const lines = classifyFloorLines(variantIds, references, details, scope.percent);
        if (lines.length > MAX_FLOOR_LINES) return { outcome: 'too-many', limit: MAX_FLOOR_LINES };
        return { outcome: 'ok', lines };
    }

    // One row past the limit tells "too many" without reading the whole facet value.
    private async variantsOf(ctx: RequestContext, scope: GrantFloorScope): Promise<string[]> {
        const rows = await ctxQuery<Array<{ id: string }>>(
            this.connection,
            ctx,
            `SELECT pv.id::text AS id FROM product_variant pv
              WHERE pv."deletedAt" IS NULL AND pv.enabled
                AND (EXISTS (SELECT 1 FROM product_facet_values_facet_value x
                               JOIN facet_value fv ON fv.id = x."facetValueId"
                               JOIN facet f ON f.id = fv."facetId"
                              WHERE x."productId" = pv."productId" AND f.code = $1 AND fv.code = $2)
                  OR EXISTS (SELECT 1 FROM product_variant_facet_values_facet_value x
                               JOIN facet_value fv ON fv.id = x."facetValueId"
                               JOIN facet f ON f.id = fv."facetId"
                              WHERE x."productVariantId" = pv.id AND f.code = $1 AND fv.code = $2))
              ORDER BY pv.id LIMIT ${MAX_SCOPE_VARIANTS + 1}`,
            [scope.facetCode, scope.facetValueCode],
        );
        return rows.map(r => r.id);
    }
}
