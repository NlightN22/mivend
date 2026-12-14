import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { RebateGoodsCondition, RebateScopeDescription } from '@mivend/plugin-rebate';
import { ctxQuery } from 'shared';

const MAX_LISTED = 500;
const UNNAMED = 'Без названия';

interface Named {
    id: string;
    name: string;
    sku?: string;
}

export interface NamedCondition {
    brands?: Named[];
    categories?: Named[];
    products?: Named[];
    productsTotal?: number;
}

export interface NamedGoods {
    include: NamedCondition[];
    exclude: NamedCondition[];
}

const RU_FIRST = `ORDER BY (t."languageCode" = 'ru') DESC, t.id`;

const BRANDS = `SELECT "externalId" AS id, name FROM manufacturer WHERE "externalId" = ANY($1)`;
const CATEGORIES = `SELECT DISTINCT ON (t.slug) substr(t.slug, 5) AS id, t.name FROM collection_translation t
    WHERE t.slug = ANY(SELECT 'cat-' || v FROM unnest($1::text[]) v) ORDER BY t.slug, (t."languageCode" = 'ru') DESC, t.id`;
const PRODUCTS = `SELECT p."customFieldsExternalid" AS id,
        (SELECT t.name FROM product_translation t WHERE t."baseId" = p.id ${RU_FIRST} LIMIT 1) AS name,
        (SELECT v.sku FROM product_variant v WHERE v."productId" = p.id AND v."deletedAt" IS NULL ORDER BY v.id LIMIT 1) AS sku
    FROM product p WHERE p."customFieldsExternalid" = ANY($1)`;

// The goods of the scope by name; the ids travel with them and are never the text shown.
export async function namedGoods(
    connection: TransactionalConnection,
    ctx: RequestContext,
    goods: RebateScopeDescription['goods'],
): Promise<NamedGoods | null> {
    if (!goods) return null;
    const names = async (sql: string, ids: string[]): Promise<Named[]> => {
        const listed = ids.slice(0, MAX_LISTED);
        const rows = await ctxQuery<Array<{ id: string; name: string | null; sku?: string }>>(
            connection,
            ctx,
            sql,
            [listed],
        );
        const known = new Map(rows.map(r => [r.id, r]));
        return listed.map(id => {
            const row = known.get(id);
            return {
                id: id.slice(0, 128),
                name: (row?.name || UNNAMED).slice(0, 200),
                ...(row?.sku ? { sku: row.sku.slice(0, 64) } : {}),
            };
        });
    };
    const condition = async (c: RebateGoodsCondition): Promise<NamedCondition> => ({
        ...(c.manufacturerIds && { brands: await names(BRANDS, c.manufacturerIds) }),
        ...(c.productCategoryIds && {
            categories: await names(CATEGORIES, c.productCategoryIds),
        }),
        ...(c.productIds && {
            products: await names(PRODUCTS, c.productIds),
            productsTotal: c.productIds.length,
        }),
    });
    const list = async (from: RebateGoodsCondition[]): Promise<NamedCondition[]> => {
        const result: NamedCondition[] = [];
        for (const c of from) result.push(await condition(c));
        return result;
    };
    return { include: await list(goods.include), exclude: await list(goods.exclude) };
}
