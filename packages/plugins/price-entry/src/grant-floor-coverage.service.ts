import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { discountedPrice } from './grant-floor-scan';
import { PriceEntryService } from './price-entry.service';

interface CoverRow {
    variantId: string;
    priceTypeCode: string;
    percent: string | number;
}

// The lowest price an approved below-floor grant lets the counterparty buy each position at, today; a position without such a grant is absent.
// The approval stays valid until the grant's end even if the floor moved up since: the price was approved by name.
@Injectable()
export class GrantFloorCoverageService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly prices: PriceEntryService,
    ) {}

    async approvedPrices(
        ctx: RequestContext,
        counterpartyId: number,
        variantIds: string[],
    ): Promise<Map<string, number>> {
        if (variantIds.length === 0) return new Map();
        const rows = await ctxQueryBounded<CoverRow>(
            this.connection,
            ctx,
            `SELECT pv.id::text AS "variantId", r."priceTypeCode", r.percent
               FROM discount_grant g
               JOIN discount_grant_counterparty gc ON gc."discountGrantId" = g.id AND gc."counterpartyId" = $1
               JOIN discount_rule r ON r.id::varchar = g."discountRuleId"
               JOIN product_variant pv ON pv.id = ANY($2::int[])
              WHERE g."allowsBelowFloor" AND g."validTo" >= now()
                AND r."validFrom" <= now() AND r."priceTypeCode" IS NOT NULL
                AND (EXISTS (SELECT 1 FROM product_facet_values_facet_value x
                               JOIN facet_value fv ON fv.id = x."facetValueId"
                               JOIN facet f ON f.id = fv."facetId"
                              WHERE x."productId" = pv."productId" AND f.code = r."facetCode" AND fv.code = r."facetValueCode")
                  OR EXISTS (SELECT 1 FROM product_variant_facet_values_facet_value x
                               JOIN facet_value fv ON fv.id = x."facetValueId"
                               JOIN facet f ON f.id = fv."facetId"
                              WHERE x."productVariantId" = pv.id AND f.code = r."facetCode" AND fv.code = r."facetValueCode"))`,
            [counterpartyId, variantIds.map(Number)],
        );
        const approved = new Map<string, number>();
        const references = new Map<string, Map<string, number>>();
        for (const row of rows) {
            let byType = references.get(row.priceTypeCode);
            if (!byType) {
                byType = await this.prices.getForVariants(ctx, variantIds, row.priceTypeCode);
                references.set(row.priceTypeCode, byType);
            }
            const reference = byType.get(row.variantId);
            if (reference === undefined) continue;
            const price = discountedPrice(reference, Number(row.percent));
            approved.set(row.variantId, Math.min(price, approved.get(row.variantId) ?? price));
        }
        return approved;
    }
}
