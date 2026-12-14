import { ALL_SLICE_KEY, type CriterionNode, type GroupNode } from './types';

export const GOODS_KINDS = {
    'product.member': 'productIds',
    'product.brand': 'manufacturerIds',
    'product.category': 'productCategoryIds',
} as const;

export type GoodsList = (typeof GOODS_KINDS)[keyof typeof GOODS_KINDS];
// Local ids, not yet mapped to the ids of the ERP.
export type GoodsCondition = Partial<Record<GoodsList, string[]>>;

export interface GoodsConditions {
    include: GoodsCondition[];
    exclude: GoodsCondition[];
}

const MAX_CONDITIONS = 20;

type Clause = CriterionNode[];

// The included tree as alternatives of conjunctions; null when there are too many.
function alternatives(root: GroupNode): Clause[] | null {
    const parts: Clause[][] = root.criteria.filter(c => !c.exclude).map(c => [[c]]);
    for (const group of root.groups) {
        const own = group.criteria.filter(c => !c.exclude);
        if (own.length === 0) continue;
        parts.push(group.operator === 'AND' ? [own] : own.map(c => [c]));
    }
    if (root.operator === 'OR') return parts.flat();
    let product: Clause[] = parts.length ? [[]] : [];
    for (const part of parts) {
        product = product.flatMap(left => part.map(right => [...left, ...right]));
        if (product.length > MAX_CONDITIONS) return null;
    }
    return product;
}

function conditionOf(clause: Clause): GoodsCondition | null {
    const condition: GoodsCondition = {};
    for (const criterion of clause) {
        if (criterion.sliceKey === ALL_SLICE_KEY) continue;
        const list = GOODS_KINDS[criterion.sliceKey as keyof typeof GOODS_KINDS];
        // Two conditions of one kind would have to intersect, which the lists cannot say.
        if (!list || criterion.operator !== 'in' || condition[list]) return null;
        const values = (Array.isArray(criterion.value) ? criterion.value : [criterion.value]).map(
            String,
        );
        if (values.length === 0) return null;
        condition[list] = values;
    }
    return condition;
}

const excluded = (node: GroupNode): CriterionNode[] => [
    ...node.criteria.filter(c => c.exclude),
    ...node.groups.flatMap(excluded),
];

// A goods scope as conditions the sales service can filter by; null when it cannot say exactly the same.
export function goodsConditions(tree: GroupNode): GoodsConditions | null {
    const clauses = alternatives(tree);
    if (!clauses || clauses.length === 0 || clauses.length > MAX_CONDITIONS) return null;
    const include = clauses.map(conditionOf);
    const exclude = excluded(tree).map(c => conditionOf([c]));
    if (exclude.length > MAX_CONDITIONS) return null;
    if (include.some(c => !c) || exclude.some(c => !c || Object.keys(c).length === 0)) return null;
    const kept = include as GoodsCondition[];
    return {
        include: kept.some(c => Object.keys(c).length === 0) ? [] : kept,
        exclude: exclude as GoodsCondition[],
    };
}
