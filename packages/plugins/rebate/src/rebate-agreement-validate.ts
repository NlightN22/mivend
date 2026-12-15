import { assortmentIssues, type AssortmentIssue, type AssortmentTerms } from './rebate-assortment';
import { validateScale, type RebateScaleStep, type ScaleIssue } from './rebate-scale';
import type { TermIssue } from './templates/document-terms';

export interface RebateAgreementDraft {
    partnerUuid: string;
    templateUuid: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    scale: RebateScaleStep[];
    limitAmount: number | null;
    goalCommitmentUuid: string | null;
    goalAmount: number | null;
    assortment?: AssortmentTerms | null;
    belowFloorAllowed?: boolean | null;
}

export interface RebateTemplateRules {
    metrics: string[];
    intervals: string[];
    maxRatePercent?: number;
    kind?: string;
    goalKinds?: string[];
    budgetPolicies?: string[];
    joiningModes?: string[];
}

export type DraftIssue =
    | ScaleIssue
    | TermIssue
    | AssortmentIssue
    | 'PERIOD_INVALID'
    | 'CURRENCY_INVALID'
    | 'METRIC_NOT_ALLOWED'
    | 'INTERVAL_NOT_ALLOWED'
    | 'GOAL_AMBIGUOUS'
    | 'LIMIT_INVALID'
    | 'GOAL_AMOUNT_INVALID'
    | 'RATE_ABOVE_TEMPLATE_MAXIMUM';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const validDay = (value: string): boolean =>
    DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
export const wholePositive = (value: number): boolean => Number.isInteger(value) && value > 0;

// The template carries the allowed metrics, intervals and rate ceiling; the code only checks the agreement against them.
export function validateDraft(
    draft: RebateAgreementDraft,
    rules: RebateTemplateRules,
): DraftIssue[] {
    const issues = new Set<DraftIssue>(validateScale(draft.scale));
    if (
        !validDay(draft.periodFrom) ||
        !validDay(draft.periodTo) ||
        draft.periodTo < draft.periodFrom
    ) {
        issues.add('PERIOD_INVALID');
    }
    if (!/^[A-Z]{3}$/.test(draft.currency)) issues.add('CURRENCY_INVALID');
    if (!rules.metrics.includes(draft.metric)) issues.add('METRIC_NOT_ALLOWED');
    if (!rules.intervals.includes(draft.settlementInterval)) issues.add('INTERVAL_NOT_ALLOWED');
    if (draft.goalCommitmentUuid !== null && draft.goalAmount !== null)
        issues.add('GOAL_AMBIGUOUS');
    if (draft.goalAmount !== null && !wholePositive(draft.goalAmount))
        issues.add('GOAL_AMOUNT_INVALID');
    if (draft.limitAmount !== null && !wholePositive(draft.limitAmount))
        issues.add('LIMIT_INVALID');
    assortmentIssues(draft).forEach(issue => issues.add(issue));
    const ceiling = rules.maxRatePercent;
    if (ceiling !== undefined && draft.scale.some(step => step.ratePercent > ceiling)) {
        issues.add('RATE_ABOVE_TEMPLATE_MAXIMUM');
    }
    return [...issues];
}
