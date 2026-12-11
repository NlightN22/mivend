import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export const ORDER_TRADING_POINT_ALIAS = 'tpj';

// A join on the guarded int cast replaces a per-order subplan; a point that does not resolve leaves
// the joined columns null, so the branch falls back to the counterparty's exactly as before.
export function orderTradingPointJoinSql(orderAlias: string): string {
    const ref = `"${orderAlias}"."customFieldsTradingpointid"`;
    return `"${ORDER_TRADING_POINT_ALIAS}".id = CASE WHEN ${ref} ~ '^[1-9][0-9]{0,8}$' THEN ${ref}::int END`;
}

export function joinOrderTradingPoint(
    qb: SelectQueryBuilder<ObjectLiteral>,
    orderAlias: string,
): void {
    if (qb.expressionMap.joinAttributes.some(j => j.alias.name === ORDER_TRADING_POINT_ALIAS))
        return;
    qb.leftJoin('trading_point', ORDER_TRADING_POINT_ALIAS, orderTradingPointJoinSql(orderAlias));
}
