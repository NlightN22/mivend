import { describe, expect, it } from 'vitest';

import { goodsConditions } from '../../goods-conditions';
import type { CriterionNode, GroupNode } from '../../types';

const crit = (
    sliceKey: string,
    value: unknown,
    exclude = false,
    operator = 'in',
): CriterionNode => ({ sliceKey, operator, value, exclude });
const node = (
    criteria: CriterionNode[],
    operator: 'AND' | 'OR' = 'AND',
    groups: GroupNode[] = [],
): GroupNode => ({ operator, criteria, groups });

describe('goodsConditions', () => {
    it('keeps the lists of an AND in one condition and exclusions apart', () => {
        const tree = node([
            crit('product.brand', [1, 2]),
            crit('product.category', ['7']),
            crit('product.member', ['9'], true),
        ]);
        expect(goodsConditions(tree)).toEqual({
            include: [{ manufacturerIds: ['1', '2'], productCategoryIds: ['7'] }],
            exclude: [{ productIds: ['9'] }],
        });
    });

    it('turns alternatives into separate conditions, groups included', () => {
        const either = node([crit('product.brand', ['1']), crit('product.member', ['2'])], 'OR');
        expect(goodsConditions(node([crit('product.category', ['7'])], 'AND', [either]))).toEqual({
            include: [
                { productCategoryIds: ['7'], manufacturerIds: ['1'] },
                { productCategoryIds: ['7'], productIds: ['2'] },
            ],
            exclude: [],
        });
    });

    it('does not restrict when an alternative is the whole assortment', () => {
        const tree = node([crit('all', true), crit('product.brand', ['1'])], 'OR');
        expect(goodsConditions(tree)?.include).toEqual([]);
    });

    it.each([
        ['a name condition', node([crit('product.name', 'bolt', false, 'contains')])],
        ['a negated inclusion', node([crit('product.brand', ['1'], false, 'notIn')])],
        [
            'two lists of one kind that must both hold',
            node([crit('product.category', ['1']), crit('product.category', ['2'])]),
        ],
        ['only exclusions', node([crit('product.brand', ['1'], true)])],
    ])('is unknown for %s', (_name, tree) => {
        expect(goodsConditions(tree)).toBeNull();
    });
});
