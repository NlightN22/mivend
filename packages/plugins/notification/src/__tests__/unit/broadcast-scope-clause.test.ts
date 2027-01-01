import { describe, expect, it } from 'vitest';

import { broadcastScopeClause } from '../../broadcast-scope-clause';

describe('broadcastScopeClause', () => {
    it('keeps each clause with its own values when the scopes use different names', () => {
        const clause = broadcastScopeClause({
            orders: { sql: 'o.id = ANY(:orderIds)', params: { orderIds: [1] } },
            counterparties: { sql: 'SELECT 1 WHERE :cpIds', params: { cpIds: [2] } },
        });
        expect(clause?.params).toMatchObject({ orderIds: [1], cpIds: [2] });
    });

    it('accepts a shared name that carries equal values', () => {
        const clause = broadcastScopeClause({
            orders: { sql: 'a', params: { adminId: 7, ids: [1, 2] } },
            counterparties: { sql: 'b', params: { adminId: 7, ids: [1, 2] } },
        });
        expect(clause?.params).toMatchObject({ adminId: 7, ids: [1, 2] });
    });

    it('throws when two different scopes share a name with different values', () => {
        expect(() =>
            broadcastScopeClause({
                orders: { sql: 'a', params: { adminId: 7 } },
                counterparties: { sql: 'b', params: { adminId: 8 } },
            }),
        ).toThrow(/adminId/);
    });

    it('returns null when both scopes are all', () => {
        expect(broadcastScopeClause({ orders: null, counterparties: null })).toBeNull();
    });
});
