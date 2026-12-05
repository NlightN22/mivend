import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    effectiveRangeCte,
    normalizePaging,
    readProductList,
    SqlParams,
    type ProductListItemDto,
    type ProductListPaging,
    type ProductRuleRow,
} from 'shared';

import { finalRangeCte, TERRITORY_RANGE, type RangeTable } from './product-rule-sql';

export type { ProductListItemDto };

// The effective products of a draft rule set, read-only and one bounded page at a time.
@Injectable()
export class ProductListPreviewService {
    constructor(private readonly connection: TransactionalConnection) {}

    paging(args: {
        search?: string | null;
        skip?: number | null;
        take?: number | null;
    }): ProductListPaging {
        return normalizePaging(args);
    }

    list(
        ctx: RequestContext,
        ownerId: number,
        rules: readonly ProductRuleRow[],
        day: string,
        paging: ProductListPaging,
        target: RangeTable = TERRITORY_RANGE,
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        const params = new SqlParams();
        const territoryRef = params.add(ownerId);
        const dayRef = params.add(day);
        const cte = `${effectiveRangeCte(rules, day, params)},\n${finalRangeCte(territoryRef, dayRef, target)}`;
        return readProductList(this.connection, ctx, cte, params, paging);
    }
}
