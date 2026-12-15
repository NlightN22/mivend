import { Injectable } from '@nestjs/common';
import { RequestContext, UserInputError } from '@vendure/core';

import { isMarkup } from './discount-benefit';
import type { DiscountGrantInput } from './discount-grant.types';
import { MAX_BELOW_FLOOR_COUNTERPARTIES, type GrantFloorLine } from './grant-floor-scan';
import { GrantFloorScanService } from './grant-floor-scan.service';

// Below the floor is only for a named list of customers and one facet value: a company-wide or whole-assortment grant never goes under it.
@Injectable()
export class GrantBelowFloorService {
    constructor(private readonly scan: GrantFloorScanService) {}

    // Null when the grant does not ask for it; otherwise the positions that need the floor approval (empty: nothing is under the floor).
    async plan(
        ctx: RequestContext,
        input: DiscountGrantInput,
        counterpartyIds: string[],
    ): Promise<GrantFloorLine[] | null> {
        // A markup only raises the price, so it never asks to go under the floor.
        if (!input.allowsBelowFloor || isMarkup(input)) return null;
        if (
            counterpartyIds.length === 0 ||
            counterpartyIds.length > MAX_BELOW_FLOOR_COUNTERPARTIES
        ) {
            throw new UserInputError(
                `A grant below the floor price needs a list of 1 to ${MAX_BELOW_FLOOR_COUNTERPARTIES} counterparties`,
            );
        }
        if (!input.productIds?.length && !(input.facetCode && input.facetValueCode)) {
            throw new UserInputError('A grant below the floor price needs a product group');
        }
        const found = await this.scan.scan(ctx, {
            priceTypeCode: input.priceTypeCode,
            facetCode: input.facetCode,
            facetValueCode: input.facetValueCode,
            productIds: input.productIds,
            percent: input.percent,
            fixedPrice: input.fixedPrice,
            counterpartyIds: counterpartyIds.map(Number),
        });
        if (found.outcome === 'too-many') {
            throw new UserInputError(
                `More than ${found.limit} positions would fall under the floor price: narrow the product group`,
            );
        }
        if (found.lines.some(l => l.unitPrice <= 0)) {
            throw new UserInputError(
                'A grant below the floor price must leave a price above zero on every position',
            );
        }
        return found.lines;
    }
}
