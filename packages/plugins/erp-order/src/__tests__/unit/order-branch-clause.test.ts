import { describe, expect, it } from 'vitest';

import { orderBranchClause } from '../../order-branch-clause';
import { orderTradingPointJoinSql } from '../../order-trading-point-join';

describe('order branch clause', () => {
    it('joins the trading point on the guarded integer cast so its primary key is used', () => {
        expect(orderTradingPointJoinSql('order')).toBe(
            `"tpj".id = CASE WHEN "order"."customFieldsTradingpointid" ~ '^[1-9][0-9]{0,8}$' THEN "order"."customFieldsTradingpointid"::int END`,
        );
    });

    it('reads the joined servicing branch, else the counterparty branch, with no per-row subquery', () => {
        const { sql, params } = orderBranchClause('counterparty', 'branch-a');

        expect(sql).toBe(
            `COALESCE("tpj"."servicingBranchId", counterparty."branchId") = :branchId`,
        );
        expect(sql).not.toContain('SELECT');
        expect(params).toEqual({ branchId: 'branch-a' });
    });
});
