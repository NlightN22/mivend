import { FULFILMENT_METRIC } from './rebate-fulfilment';
import { GROWTH_METRIC } from './rebate-growth';
import type { RebateScaleStep } from './rebate-scale';
import type { FieldRule } from './templates/mechanism-template.types';

export const ASSORTMENT_METRIC = 'assortment';
export const MAX_ASSORTMENT_ITEMS = 30;
export const ASSORTMENT_KINDS = ['product', 'brand', 'category'] as const;

export type AssortmentKind = (typeof ASSORTMENT_KINDS)[number];

export interface AssortmentItemRef {
    kind: AssortmentKind;
    erpId: string;
}

export interface AssortmentItem extends AssortmentItemRef {
    name: string;
}

// "Bought `target` of the listed items": the rate is paid only when that many of them were shipped in the interval.
export interface AssortmentTerms {
    target: number;
    items: AssortmentItem[];
}

export interface AssortmentProgress {
    bought: number;
    target: number;
    total: number;
    met: boolean;
    missing: AssortmentItem[];
}

export type AssortmentIssue =
    | 'ASSORTMENT_REQUIRED'
    | 'ASSORTMENT_NOT_APPLICABLE'
    | 'ASSORTMENT_ITEMS_INVALID'
    | 'ASSORTMENT_ITEM_UNKNOWN'
    | 'ASSORTMENT_TARGET_INVALID'
    | 'ASSORTMENT_SCALE_INVALID'
    | 'GOAL_NOT_APPLICABLE';

export interface AssortmentDraft {
    metric: string;
    scale: RebateScaleStep[];
    assortment?: AssortmentTerms | null;
    goalAmount: number | null;
    goalPartnerCommitmentUuid?: string | null;
}

export function assortmentIssues(draft: AssortmentDraft): AssortmentIssue[] {
    const terms = draft.assortment ?? null;
    if (draft.metric !== ASSORTMENT_METRIC) return terms ? ['ASSORTMENT_NOT_APPLICABLE'] : [];
    const issues: AssortmentIssue[] = [];
    if (draft.goalAmount !== null || draft.goalPartnerCommitmentUuid)
        issues.push('GOAL_NOT_APPLICABLE');
    // One rate on the whole turnover: the condition is the item count, not a turnover threshold.
    if (draft.scale.length !== 1 || draft.scale[0].threshold !== 0) {
        issues.push('ASSORTMENT_SCALE_INVALID');
    }
    if (!terms) return [...issues, 'ASSORTMENT_REQUIRED'];
    const keys = new Set(terms.items.map(i => `${i.kind}:${i.erpId}`));
    const count = terms.items.length;
    if (count < 1 || count > MAX_ASSORTMENT_ITEMS || keys.size !== count) {
        issues.push('ASSORTMENT_ITEMS_INVALID');
    }
    if (!Number.isInteger(terms.target) || terms.target < 1 || terms.target > count) {
        issues.push('ASSORTMENT_TARGET_INVALID');
    }
    return issues;
}

// Kept with the money booked, shaped as the approval service's `assortment {met, total, target}`.
export interface AssortmentCounts {
    met: number;
    total: number;
    target: number;
}

export const assortmentCounts = (p: AssortmentProgress | null | undefined): string | null =>
    p
        ? JSON.stringify({
              met: p.bought,
              total: p.total,
              target: p.target,
          } satisfies AssortmentCounts)
        : null;

export function assortmentProgress(terms: AssortmentTerms, bought: boolean[]): AssortmentProgress {
    const count = bought.filter(Boolean).length;
    return {
        bought: count,
        target: terms.target,
        total: terms.items.length,
        met: count >= terms.target,
        missing: terms.items.filter((_, i) => !bought[i]),
    };
}

const MONEY_GOAL_FIELDS = ['goalAmount', 'commitment'];

// An assortment or growth document has no money goal, so the template's rules about one do not bind it.
export const termsFor = (metric: string, rules: FieldRule[]): FieldRule[] => {
    if (metric === ASSORTMENT_METRIC || metric === GROWTH_METRIC) {
        return rules.filter(r => !MONEY_GOAL_FIELDS.includes(r.field));
    }
    // A fulfilment document is judged by the commitment itself, never by a money figure beside it.
    return metric === FULFILMENT_METRIC ? rules.filter(r => r.field !== 'goalAmount') : rules;
};
