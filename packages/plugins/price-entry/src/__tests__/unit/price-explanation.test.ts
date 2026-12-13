import { describe, expect, it } from 'vitest';

import { explainWinner, sourceKindOf } from '../../price-explanation';

const row = { kind: 'grant', ruleId: 'rule-a', percent: 7, basePrice: 1000, storedUnitPrice: 930 };

describe('price explanation projection', () => {
    it('keeps only the winner fields', () => {
        const leaky = { ...row, candidates: [{ ruleId: 'x' }], floor: 1, setterErpId: 'm' };
        expect(Object.keys(explainWinner(leaky, null)).sort()).toEqual([
            'percent',
            'price',
            'referencePrice',
            'sourceKind',
            'sourceNumber',
            'sourceTitle',
        ]);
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
