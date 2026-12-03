import { UserInputError } from '@vendure/core';

import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import { SqlParams } from './product-rule-sql';

export const MAX_LIST_TAKE = 50;
export const MIN_LIST_SEARCH = 3;

export interface ProductListPaging {
    search: string;
    skip: number;
    take: number;
}

export function normalizePaging(args: {
    search?: string | null;
    skip?: number | null;
    take?: number | null;
}): ProductListPaging {
    const search = (args.search ?? '').trim();
    if (search && search.length < MIN_LIST_SEARCH) {
        throw new UserInputError(`A search needs at least ${MIN_LIST_SEARCH} characters`);
    }
    const take = Math.min(Math.max(Math.trunc(args.take ?? MAX_LIST_TAKE), 1), MAX_LIST_TAKE);
    const skip = Math.min(Math.max(Math.trunc(args.skip ?? 0), 0), MAX_EFFECTIVE_PRODUCTS);
    return { search, skip, take };
}

export const NAME_SQL = `(SELECT pt."name" FROM product_translation pt WHERE pt."baseId" = p.id ORDER BY pt.id LIMIT 1)`;

// `cte` ends in final_range; the page and the count read the same distinct products, both bounded.
export function productListSql(
    cte: string,
    params: SqlParams,
    paging: ProductListPaging,
): { page: string; count: string; countParamCount: number } {
    const base = `SELECT p.id::text AS id, COALESCE(${NAME_SQL}, '') AS name,
            p."customFieldsExternalid" AS code, m."name" AS "brandName"
        FROM (SELECT DISTINCT "productId" FROM final_range) f
        JOIN product p ON p.id = f."productId"
        LEFT JOIN manufacturer m ON m.id = p."customFieldsManufacturerid"`;
    const term = paging.search ? params.add(paging.search.toLowerCase()) : null;
    const where = term
        ? `WHERE strpos(lower(s.name), ${term}) > 0 OR strpos(lower(COALESCE(s.code, '')), ${term}) > 0`
        : '';
    const countParamCount = params.values.length;
    const skip = params.add(paging.skip);
    const take = params.add(paging.take);
    return {
        countParamCount,
        page: `WITH ${cte} SELECT s.* FROM (${base}) s ${where} ORDER BY s.name, s.id OFFSET ${skip} LIMIT ${take}`,
        count: `WITH ${cte} SELECT count(*)::int AS total FROM (SELECT 1 FROM (${base}) s ${where} LIMIT ${MAX_EFFECTIVE_PRODUCTS + 1}) c`,
    };
}
