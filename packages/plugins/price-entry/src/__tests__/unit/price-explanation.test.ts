import { describe, expect, it } from 'vitest';

import { explainWinner, sourceKindOf, winnerRowOf } from '../../price-explanation';

const row = { kind: 'grant', ruleId: 'rule-a', percent: 7, basePrice: 1000, storedUnitPrice: 930 };

describe('price explanation projection', () => {
    it('keeps only the winner fields', () => {
        const leaky = { ...row, candidates: [{ ruleId: 'x' }], floor: 1, setterErpId: 'm' };
        expect(Object.keys(explainWinner(leaky, null)).sort()).toEqual([
            'benefitType',
            'percent',
            'price',
            'referencePrice',
            'sourceKind',
            'sourceNumber',
            'sourceTitle',
        ]);
    });

    it('explains a markup as the plain list price, with no percent and no source', () => {
        const markup = { ...row, percent: -10, storedUnitPrice: 1100 };
        expect(explainWinner(markup, { number: '1', title: 't' })).toEqual({
            sourceKind: 'list',
            sourceNumber: null,
            sourceTitle: null,
            percent: null,
            benefitType: null,
            referencePrice: 1100,
            price: 1100,
        });
    });

    it('names a special term only when it is shown to the customer', () => {
        expect(explainWinner(row, { number: '2000000001', title: 'Spring' })).toMatchObject({
            sourceKind: 'personal',
            sourceNumber: '2000000001',
            sourceTitle: 'Spring',
        });
        expect(explainWinner(row, null)).toMatchObject({
            sourceKind: 'personal',
            sourceNumber: null,
            sourceTitle: null,
        });
    });

    it('never names a source for a kind other than a personal discount', () => {
        expect(
            explainWinner({ ...row, kind: 'ladder' }, { number: '1', title: 't' }),
        ).toMatchObject({ sourceKind: 'volume', sourceNumber: null });
    });

    it.each([
        ['none', 'list'],
        ['ladder', 'volume'],
        ['grant', 'personal'],
        ['setup', 'personal'],
        ['manual', 'personal'],
        ['promo', 'promo'],
        ['unknown', 'list'],
    ])('%s is %s', (kind, expected) => {
        expect(sourceKindOf(kind)).toBe(expected);
    });
});

describe('winner row of a live trace', () => {
    const trace = {
        priceTypeCode: 'price-type-wholesale',
        basePrice: 1000,
        percent: 7,
        customerPrice: 930,
        winner: {
            kind: 'setup' as const,
            ruleId: 'rule-a',
            ruleVersion: 'v',
            percent: 7,
            applicable: true,
            reason: 'won',
        },
        candidates: [],
        truncated: false,
    };

    it('keeps the winner only and never the price type or the candidates', () => {
        expect(winnerRowOf(trace)).toEqual({
            kind: 'setup',
            ruleId: 'rule-a',
            percent: 7,
            basePrice: 1000,
            storedUnitPrice: 930,
        });
    });

    it('is a list price when no rule won', () => {
        expect(winnerRowOf({ ...trace, winner: null, percent: null })).toMatchObject({
            kind: 'none',
            ruleId: null,
        });
    });
});
