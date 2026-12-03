import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import {
    effectiveRangeCte,
    finalRangeCte,
    SqlParams,
    TERRITORY_RANGE,
    type RangeTable,
} from './product-rule-sql';
import { normalizePaging, productListSql, type ProductListPaging } from './product-list-sql';
import type { ProductRuleRow } from './product-rule-types';

export interface ProductListItemDto {
    id: string;
    name: string;
    code: string | null;
    brandName: string | null;
}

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

    async list(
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
        const sql = productListSql(cte, params, paging);
        const items = await ctxQuery<ProductListItemDto[]>(
            this.connection,
            ctx,
            sql.page,
            params.values,
        );
        const [row] = await ctxQuery<Array<{ total: number }>>(
            this.connection,
            ctx,
            sql.count,
            params.values.slice(0, sql.countParamCount),
        );
        return { items, totalItems: row?.total ?? 0 };
    }
}
