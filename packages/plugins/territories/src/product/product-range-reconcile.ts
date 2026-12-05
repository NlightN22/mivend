import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ctxQuery,
    ctxQueryBounded,
    effectiveRangeCte,
    SqlParams,
    type ProductRuleRow,
} from 'shared';

import { MAX_EFFECTIVE_PRODUCTS } from './product-limits';
import type { RangeTable } from './product-rule-sql';

// Products whose stored periods from `day` on differ from the ones the rules give now.
async function differingProducts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ownerId: number,
    rules: readonly ProductRuleRow[],
    day: string,
    target: RangeTable,
): Promise<number[]> {
    const params = new SqlParams();
    const ownerRef = params.add(ownerId);
    const dayRef = params.add(day);
    const rows = await ctxQueryBounded<{ productId: number }>(
        connection,
        ctx,
        `WITH ${effectiveRangeCte(rules, day, params)},
         stored AS (SELECT "productId",
                range_agg(daterange(GREATEST("validFrom", ${dayRef}::date), "validTo")) AS mr
            FROM ${target.table}
            WHERE "${target.owner}" = ${ownerRef} AND ("validTo" IS NULL OR "validTo" > ${dayRef}::date)
            GROUP BY "productId"),
         fresh AS (SELECT "productId", range_agg(daterange("validFrom", "validTo")) AS mr
            FROM eff_range GROUP BY "productId")
         SELECT "productId" FROM stored FULL JOIN fresh USING ("productId")
         WHERE stored.mr IS DISTINCT FROM fresh.mr`,
        params.values,
        // Both sides are within the products limit: the stored one by every write, the fresh one by the caller.
        MAX_EFFECTIVE_PRODUCTS * 2,
    );
    return rows.map(row => row.productId);
}

// Rewrites from `day` on only the products that differ, so unchanged periods are never split; returns their number.
export async function reconcileRange(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ownerId: number,
    rules: readonly ProductRuleRow[],
    day: string,
    target: RangeTable,
): Promise<number> {
    const ids = await differingProducts(connection, ctx, ownerId, rules, day, target);
    if (ids.length === 0) return 0;
    const own = `"${target.owner}" = $1 AND "productId" = ANY($3::int[])`;
    await ctxQuery(
        connection,
        ctx,
        `DELETE FROM ${target.table} WHERE ${own} AND "validFrom" >= $2::date`,
        [ownerId, day, ids],
    );
    await ctxQuery(
        connection,
        ctx,
        `UPDATE ${target.table} SET "validTo" = $2::date
         WHERE ${own} AND "validFrom" < $2::date AND ("validTo" IS NULL OR "validTo" > $2::date)`,
        [ownerId, day, ids],
    );
    const params = new SqlParams();
    const ownerRef = params.add(ownerId);
    const idsRef = params.add(ids);
    await ctxQuery(
        connection,
        ctx,
        `WITH ${effectiveRangeCte(rules, day, params)}
         INSERT INTO ${target.table} ("${target.owner}", "productId", "validFrom", "validTo")
         SELECT ${ownerRef}::int, "productId", "validFrom", "validTo" FROM eff_range
         WHERE "productId" = ANY(${idsRef}::int[])`,
        params.values,
    );
    return ids.length;
}
