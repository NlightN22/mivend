import type { RebateScaleStep } from './rebate-scale';
import type { RebateGoodsCondition } from './rebate-turnover-filter';

export const FULFILMENT_METRIC = 'commitment-fulfilment';
// The only step of a fulfilment scale, in percent of the commitment target.
export const FULFILMENT_THRESHOLD = 100;

// The essential terms of the partner commitment, copied into the agreement version.
export interface CommitmentTerms {
    number: string;
    kind: 'amount' | 'weight';
    // Minor units of the agreement currency for 'amount', kilograms for 'weight'.
    target: number;
    scope: 'contract' | 'brand' | 'category';
    manufacturerId: string | null;
    categoryId: string | null;
}

export interface FulfilmentProgress {
    kind: CommitmentTerms['kind'];
    target: number;
    achieved: number;
    // Rounded down, so 100 is shown only when the commitment is fulfilled.
    percent: number;
    met: boolean;
}

export type FulfilmentIssue =
    | 'COMMITMENT_REQUIRED'
    | 'FULFILMENT_SCALE_INVALID'
    | 'GOAL_NOT_APPLICABLE';

export function fulfilmentIssues(draft: {
    metric: string;
    scale: RebateScaleStep[];
    goalAmount: number | null;
    goalPartnerCommitmentUuid?: string | null;
}): FulfilmentIssue[] {
    if (draft.metric !== FULFILMENT_METRIC) return [];
    const issues: FulfilmentIssue[] = [];
    if (!draft.goalPartnerCommitmentUuid) issues.push('COMMITMENT_REQUIRED');
    if (draft.goalAmount !== null) issues.push('GOAL_NOT_APPLICABLE');
    if (draft.scale.length !== 1 || draft.scale[0].threshold !== FULFILMENT_THRESHOLD) {
        issues.push('FULFILMENT_SCALE_INVALID');
    }
    return issues;
}

export const commitmentGoods = (
    terms: CommitmentTerms | null | undefined,
): RebateGoodsCondition | undefined => {
    if (terms?.scope === 'brand') return { manufacturerIds: [terms.manufacturerId as string] };
    if (terms?.scope === 'category') return { productCategoryIds: [terms.categoryId as string] };
    return undefined;
};

const exact = (value: number): number => Math.round(value * 1000);

export function fulfilmentProgress(terms: CommitmentTerms, achieved: number): FulfilmentProgress {
    const done = exact(achieved);
    const target = exact(terms.target);
    return {
        kind: terms.kind,
        target: terms.target,
        achieved: done / 1000,
        percent: Math.max(0, Math.floor((done * 100) / target)),
        met: done >= target,
    };
}

// Nothing below 100 percent; from it one rate on the whole money of the purchases.
export const fulfilmentScale = (scale: RebateScaleStep[], met: boolean): RebateScaleStep[] =>
    met && scale[0] ? [{ threshold: 0, ratePercent: scale[0].ratePercent }] : [];
