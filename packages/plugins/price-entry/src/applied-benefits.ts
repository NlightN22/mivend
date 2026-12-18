import { sourceKindOf, type PriceSourceKind, type PublishedSource } from './price-explanation';

export interface AppliedBenefit {
    sourceKind: PriceSourceKind;
    sourceNumber: string | null;
    sourceTitle: string | null;
    percent: number;
    lineCount: number;
}

export interface NextBenefit {
    orderLineId: string;
    addQuantity: number;
    percent: number;
}

export interface CartBenefits {
    applied: AppliedBenefit[];
    next: NextBenefit[];
}

export interface SecuredLine {
    orderLineId: string;
    orderedQuantity: number;
    securedQuantity: number;
}

export interface OrderBenefits extends CartBenefits {
    lines: SecuredLine[];
}

export interface WinnerGroup {
    kind: string;
    ruleId: string | null;
    percent: number | null;
    lineCount: number;
}

export const MAX_BENEFITS = 50;

// Markups and list prices are not benefits; rules the customer cannot tell apart are one row.
export function appliedBenefits(
    groups: WinnerGroup[],
    sources: Map<string, PublishedSource>,
): AppliedBenefit[] {
    const merged = new Map<string, AppliedBenefit>();
    for (const group of groups) {
        const sourceKind = sourceKindOf(group.kind);
        const percent = group.percent ?? 0;
        if (sourceKind === 'list' || percent <= 0) continue;
        const source =
            group.kind === 'grant' && group.ruleId ? sources.get(group.ruleId) : undefined;
        const key = `${sourceKind}|${source?.number ?? ''}|${percent}`;
        const existing = merged.get(key);
        if (existing) existing.lineCount += group.lineCount;
        else
            merged.set(key, {
                sourceKind,
                sourceNumber: source?.number ?? null,
                sourceTitle: source?.title ?? null,
                percent,
                lineCount: group.lineCount,
            });
    }
    return [...merged.values()].sort((a, b) => b.percent - a.percent).slice(0, MAX_BENEFITS);
}
