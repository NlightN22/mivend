import { describe, expect, it } from 'vitest';

import {
    decimalToMinor,
    dominantCurrency,
    factOfLines,
    minorByDimension,
    sumTables,
} from '../../sales-plan-fact-calc';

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
    ];

    it('sums the managers into the department and gives a customer its own figure', () => {
        const fact = factOfLines(
            lines,
            { values: new Map([['mgr-1', 100]]), complete: true },
            { values: new Map([['customer-1', 40]]), complete: true },
        );
        expect(fact.get(2)).toBe(100);
        expect(fact.get(3)).toBe(0);
        expect(fact.get(1)).toBe(100);
        expect(fact.get(4)).toBe(40);
    });

    it('has no fact at all when the analytics service did not answer', () => {
        const fact = factOfLines(lines, null, null);
        expect([...fact.values()].every(value => value === null)).toBe(true);
    });
});

describe('factOfLines under a narrower analytics scope', () => {
    const lines = [
        { id: 1, parentLineId: null, kind: 'department' as const, subjectId: 'dep' },
        { id: 2, parentLineId: 1, kind: 'manager' as const, subjectId: 'mgr-1' },
        { id: 3, parentLineId: 1, kind: 'manager' as const, subjectId: 'mgr-2' },
    ];

    it('has no figure for a manager the limited answer left out, and so none for the department', () => {
        const fact = factOfLines(
            lines,
            { values: new Map([['mgr-1', 100]]), complete: false },
            null,
        );
        expect(fact.get(2)).toBe(100);
        expect(fact.get(3)).toBeNull();
        expect(fact.get(1)).toBeNull();
    });
});

describe('factOfLines with a head level', () => {
    const lines = [
        { id: 1, parentLineId: null, kind: 'department' as const, subjectId: 'dep' },
        { id: 2, parentLineId: 1, kind: 'head' as const, subjectId: 'head-1' },
        { id: 3, parentLineId: 2, kind: 'manager' as const, subjectId: 'mgr-1' },
        { id: 4, parentLineId: 2, kind: 'manager' as const, subjectId: 'mgr-2' },
    ];

    it('sums the managers into the head and the head into the department', () => {
        const fact = factOfLines(
            lines,
            {
                values: new Map([
                    ['mgr-1', 100],
                    ['mgr-2', 50],
                ]),
                complete: true,
            },
            null,
        );
        expect(fact.get(2)).toBe(150);
        expect(fact.get(1)).toBe(150);
    });

    it('has no head fact when any manager has none', () => {
        const fact = factOfLines(
            lines,
            { values: new Map([['mgr-1', 100]]), complete: false },
            null,
        );
        expect(fact.get(2)).toBeNull();
        expect(fact.get(1)).toBeNull();
    });
});

describe('sumTables', () => {
    it('adds the months of a key and is complete only when every month is', () => {
        const total = sumTables([
            {
                values: new Map([
                    ['m', 100],
                    ['n', 1],
                ]),
                complete: true,
            },
            { values: new Map([['m', 50]]), complete: false },
        ]);
        expect(total.values.get('m')).toBe(150);
        expect(total.values.get('n')).toBe(1);
        expect(total.complete).toBe(false);
    });
});

describe('dominantCurrency', () => {
    it('is the currency with the largest total, null when there is no figure', () => {
        expect(
            dominantCurrency([
                { dimensionId: 'm', currency: 'RUB', amount: '10.00' },
                { dimensionId: 'm', currency: 'USD', amount: '99.00' },
            ]),
        ).toBe('USD');
        expect(dominantCurrency([{ dimensionId: 'm', currency: 'RUB', amount: 'n/a' }])).toBeNull();
        expect(dominantCurrency([])).toBeNull();
    });
});
