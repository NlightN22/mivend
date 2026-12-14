import { describe, expect, it } from 'vitest';

import {
    assertNoConflicts,
    conflictMessage,
    isExclusionViolation,
} from '../../product/product-conflict-rules';
import type { ProductConflictDto } from '../../product/product-rule-types';

const conflict = (n: number): ProductConflictDto => ({
    counterpartyId: String(n),
    counterpartyErpId: `cp-${n}`,
    counterpartyName: `Customer ${n}`,
    otherTerritoryId: '7',
    otherTerritoryName: 'Territory A',
    partnerNumber: null,
    partnerName: null,
    products: n,
    from: '2026-02-01',
    to: null,
});

describe('product conflicts', () => {
    it('names the counterparty, the number of products, the territory and the period', () => {
        expect(conflictMessage([conflict(2)], 1)).toBe(
            'Product overlap: counterparty "Customer 2" (cp-2): 2 product(s) already in territory "Territory A" (2026-02-01 - open end)',
        );
    });

    it('names the counterparty and never the partner', () => {
        const named = { ...conflict(2), partnerNumber: '1042', partnerName: 'Partner A' };
        expect(conflictMessage([named], 1)).toContain(
            `counterparty "${named.counterpartyName}" (cp-2): 2 product(s)`,
        );
    });

    it('shows the first three and counts the rest', () => {
        const message = conflictMessage([1, 2, 3, 4].map(conflict), 9);
        expect(message).toContain('cp-3');
        expect(message).not.toContain('cp-4');
        expect(message).toContain('and 6 more');
    });

    it('throws only when there is a conflict', () => {
        expect(() => assertNoConflicts([], 0)).not.toThrow();
        expect(() => assertNoConflicts([conflict(1)], 1)).toThrow(/Product overlap/);
    });

    it('recognises the exclusion violation of the database', () => {
        expect(isExclusionViolation({ code: '23P01' })).toBe(true);
        expect(isExclusionViolation({ driverError: { code: '23P01' } })).toBe(true);
        expect(isExclusionViolation({ code: '23505' })).toBe(false);
        expect(isExclusionViolation(null)).toBe(false);
    });
});
