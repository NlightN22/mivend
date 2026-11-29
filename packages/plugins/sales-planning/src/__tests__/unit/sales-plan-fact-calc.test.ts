import { describe, expect, it } from 'vitest';

import { decimalToMinor, factOfLines, minorByDimension } from '../../sales-plan-fact-calc';

describe('minorByDimension', () => {
    it('keeps the currency with the largest total and converts to minor units', () => {
        const result = minorByDimension([
            { dimensionId: 'mgr-1', currency: 'RUB', amount: '1000.50' },
            { dimensionId: 'mgr-1', currency: 'RUB', amount: '10.00' },
            { dimensionId: 'mgr-2', currency: 'USD', amount: '5.00' },
        ]);
        expect(result.get('mgr-1')).toBe(101_050);
        expect(result.has('mgr-2')).toBe(false);
    });

    it('drops a malformed figure instead of counting it as zero', () => {
        expect(decimalToMinor('12,5')).toBeNull();
        expect(minorByDimension([{ dimensionId: 'm', currency: 'RUB', amount: 'n/a' }]).size).toBe(
            0,
        );
    });
});

describe('factOfLines', () => {
    const lines = [
        { id: 1, parentLineId: null, kind: 'department' as const, subjectId: 'dep' },
        { id: 2, parentLineId: 1, kind: 'manager' as const, subjectId: 'mgr-1' },
        { id: 3, parentLineId: 1, kind: 'manager' as const, subjectId: 'mgr-2' },
        { id: 4, parentLineId: 2, kind: 'customer' as const, subjectId: 'customer-1' },
        { id: 5, parentLineId: 4, kind: 'brand' as const, subjectId: 'brand-1' },
    ];

    it('sums the managers into the department and leaves a brand without a fact', () => {
        const fact = factOfLines(lines, new Map([['mgr-1', 100]]), new Map([['customer-1', 40]]));
        expect(fact.get(2)).toBe(100);
        expect(fact.get(3)).toBe(0);
        expect(fact.get(1)).toBe(100);
        expect(fact.get(4)).toBe(40);
        expect(fact.get(5)).toBeNull();
    });

    it('has no fact at all when the analytics service did not answer', () => {
        const fact = factOfLines(lines, null, null);
        expect([...fact.values()].every(value => value === null)).toBe(true);
    });
});
