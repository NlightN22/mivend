import { ORDER_TRADING_POINT_ALIAS } from './order-trading-point-join';

type BranchClause = { sql: string; params: Record<string, string | null> };

// Read-time branch (#263): the trading point's servicing branch, else the counterparty's; none means hidden (#286).
// The caller left-joins the order's trading point as ORDER_TRADING_POINT_ALIAS (orderTradingPointJoinSql).
export function readTimeBranchSql(counterpartyAlias: string): string {
    return `COALESCE("${ORDER_TRADING_POINT_ALIAS}"."servicingBranchId", ${counterpartyAlias}."branchId")`;
}

export function orderBranchClause(
    counterpartyAlias: string,
    branchId: string | null,
): BranchClause {
    return { sql: `${readTimeBranchSql(counterpartyAlias)} = :branchId`, params: { branchId } };
}

// A proforma takes its order's point; a contract proforma (no order) falls through to its counterparty.
// The caller left-joins the order's trading point as tradingPointAlias (a join, not per-row subqueries).
export function proformaBranchClause(
    tradingPointAlias: string,
    counterpartyAlias: string,
    branchId: string | null,
): BranchClause {
    return {
        sql: `COALESCE("${tradingPointAlias}"."servicingBranchId", ${counterpartyAlias}."branchId") = :branchId`,
        params: { branchId },
    };
}
