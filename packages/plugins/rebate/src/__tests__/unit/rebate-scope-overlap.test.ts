import { describe, expect, it } from 'vitest';

import { scopesApart, type RebateScopeFilter } from '../../rebate-scope-overlap';
import type { RebateGoodsCondition } from '../../rebate-turnover-filter';

const scope = (
    include: RebateGoodsCondition[],
    counterpartyIds: number[] | null = null,
): RebateScopeFilter => ({ counterpartyIds, include, exclude: [] });

describe('scopesApart', () => {
    it.each([
        ['an unknown scope', null, scope([{ productIds: ['a'] }])],
        ['no goods condition on one side', scope([]), scope([{ productIds: ['a'] }])],
        ['a shared product', scope([{ productIds: ['a', 'b'] }]), scope([{ productIds: ['b'] }])],
        [
            'goods in different dimensions',
            scope([{ productIds: ['a'] }]),
            scope([{ manufacturerIds: ['m'] }]),
        ],
        [
            'a parent and a child category',
            scope([{ productCategoryIds: ['fasteners'] }]),
            scope([{ productCategoryIds: ['bolts'] }]),
        ],
        [
            'different categories with the same brand',
            scope([{ productCategoryIds: ['a'], manufacturerIds: ['m'] }]),
            scope([{ productCategoryIds: ['b'], manufacturerIds: ['m'] }]),
        ],
        ['all counterparties on both sides', scope([]), scope([])],
        ['a shared counterparty', scope([], [1, 2]), scope([], [2])],
    ])('is not apart for %s', (_name, a, b) => {
        expect(scopesApart(a, b)).toBe(false);
    });

    it.each([
        ['different products', scope([{ productIds: ['a'] }]), scope([{ productIds: ['b'] }])],
        [
            'different brands',
            scope([{ manufacturerIds: ['m'] }]),
            scope([{ manufacturerIds: ['n'] }]),
        ],
        ['different counterparties', scope([], [1]), scope([], [2])],
        ['a participant outside the program', 'outside', scope([])],
    ] as Array<[string, RebateScopeFilter, RebateScopeFilter]>)(
        'is apart for %s',
        (_name, a, b) => {
            expect(scopesApart(a, b)).toBe(true);
        },
    );

    it('needs every pair of conditions to be apart', () => {
        const a = scope([{ productIds: ['a'] }, { productIds: ['c'] }]);
        expect(scopesApart(a, scope([{ productIds: ['b'] }]))).toBe(true);
        expect(scopesApart(a, scope([{ productIds: ['b', 'c'] }]))).toBe(false);
    });
});
