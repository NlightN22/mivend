import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';

import { ctxQuery } from '../ctx-query';
import { PRODUCT_PREVIEW_CAP } from './limits';
import { PRODUCT_MANUFACTURER_COLUMN, SqlParams } from './sql';

export const MAX_PRODUCT_LIST_TAKE = 50;
export const MIN_PRODUCT_LIST_SEARCH = 3;

export interface ProductListPaging {
    search: string;
    skip: number;
    take: number;
}

export interface ProductListItemDto {
    id: string;
    name: string;
    code: string | null;
    brandName: string | null;
}

export function normalizePaging(args: {
    search?: string | null;
    skip?: number | null;
    take?: number | null;
}): ProductListPaging {
    const search = (args.search ?? '').trim();
    if (search && search.length < MIN_PRODUCT_LIST_SEARCH) {
        throw new UserInputError(`A search needs at least ${MIN_PRODUCT_LIST_SEARCH} characters`);
    }
    const take = Math.min(
        Math.max(Math.trunc(args.take ?? MAX_PRODUCT_LIST_TAKE), 1),
        MAX_PRODUCT_LIST_TAKE,
    );
    const skip = Math.min(Math.max(Math.trunc(args.skip ?? 0), 0), PRODUCT_PREVIEW_CAP);
    return { search, skip, take };
}

export const NAME_SQL = `(SELECT pt."name" FROM product_translation pt WHERE pt."baseId" = p.id ORDER BY pt.id LIMIT 1)`;

// `cte` defines `source` (a productId column); the page and the count read the same distinct products, both bounded.
export function productListSql(
    cte: string,
    params: SqlParams,
    paging: ProductListPaging,
    source = 'final_range',
): { page: string; count: string; countParamCount: number } {
    const base = `SELECT p.id::text AS id, COALESCE(${NAME_SQL}, '') AS name,
            p."customFieldsExternalid" AS code, m."name" AS "brandName"
        FROM (SELECT DISTINCT "productId" FROM ${source}) f
        JOIN product p ON p.id = f."productId"
        LEFT JOIN manufacturer m ON m.id = p."${PRODUCT_MANUFACTURER_COLUMN}"`;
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
        count: `WITH ${cte} SELECT count(*)::int AS total FROM (SELECT 1 FROM (${base}) s ${where} LIMIT ${PRODUCT_PREVIEW_CAP + 1}) c`,
    };
}

// One page of the distinct products of `source`; the total is counted up to the preview cap plus one.
export async function readProductList(
    connection: TransactionalConnection,
    ctx: RequestContext,
    cte: string,
    params: SqlParams,
    paging: ProductListPaging,
    source = 'final_range',
): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
    const sql = productListSql(cte, params, paging, source);
    const items = await ctxQuery<ProductListItemDto[]>(connection, ctx, sql.page, params.values);
    const [row] = await ctxQuery<Array<{ total: number }>>(
        connection,
        ctx,
        sql.count,
        params.values.slice(0, sql.countParamCount),
    );
    return { items, totalItems: row?.total ?? 0 };
}
