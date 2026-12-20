import {
    addFact,
    emptyCounts,
    worstState,
    type StateCounts,
    type SummaryState,
} from './commitment-rollup';

export interface BrandCommitmentRow {
    scope: string;
    brandManufacturerId: string | null;
    brandName: string | null;
    productCategoryId: string | null;
    kind: string;
    currency: string;
    target: string;
    consumed: string | null;
    state: string | null;
    unreachable: boolean;
    ratio: string | null;
    evaluatedAt: Date | null;
    hasLeftOut?: boolean;
}

export interface BrandCommitmentSummary {
    scope: string;
    brandManufacturerId: string | null;
    brandName: string | null;
    productCategoryId: string | null;
    kind: string;
    currency: string;
    target: string;
    consumed: string;
    remaining: string;
    worstState: SummaryState;
    worstRatio: string | null;
    counts: StateCounts;
    commitments: number;
    evaluatedAt: Date | null;
    hasLeftOut: boolean;
}

const keyOf = (row: BrandCommitmentRow): string =>
    [row.scope, row.brandManufacturerId, row.productCategoryId, row.kind, row.currency].join('|');

const fixed = (value: number): string => value.toFixed(3);

// Sums are never mixed across kind or currency; remaining is per commitment, so an overshoot does not hide a gap.
export function rollUpBrands(rows: readonly BrandCommitmentRow[]): BrandCommitmentSummary[] {
    const groups = new Map<string, BrandCommitmentRow[]>();
    for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
    return [...groups.values()].map(group => {
        const counts = emptyCounts();
        let target = 0;
        let consumed = 0;
        let remaining = 0;
        for (const row of group) {
            addFact(counts, row.state, row.unreachable);
            const own = Number(row.consumed ?? 0);
            target += Number(row.target);
            consumed += own;
            remaining += Math.max(Number(row.target) - own, 0);
        }
        const ratios = group.flatMap(row => (row.ratio === null ? [] : [Number(row.ratio)]));
        const evaluated = group.flatMap(row => (row.evaluatedAt ? [row.evaluatedAt] : []));
        const [first] = group;
        return {
            scope: first.scope,
            brandManufacturerId: first.brandManufacturerId,
            brandName: first.brandName,
            productCategoryId: first.productCategoryId,
            kind: first.kind,
            currency: first.currency,
            target: fixed(target),
            consumed: fixed(consumed),
            remaining: fixed(remaining),
            worstState: worstState(counts),
            worstRatio: ratios.length ? String(Math.min(...ratios)) : null,
            counts,
            commitments: group.length,
            hasLeftOut: group.some(row => row.hasLeftOut === true),
            evaluatedAt: evaluated.length
                ? evaluated.reduce((a, b) => (b.getTime() < a.getTime() ? b : a))
                : null,
        };
    });
}
