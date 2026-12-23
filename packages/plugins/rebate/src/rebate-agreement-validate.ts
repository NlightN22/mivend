import { fundingIssues, type FundingIssue } from './rebate-funding';
import {
    FULFILMENT_METRIC,
    fulfilmentIssues,
    type CommitmentTerms,
    type FulfilmentIssue,
} from './rebate-fulfilment';
import { goalIsAmbiguous, type GoalIssue } from './rebate-goal';
import { VOLUME_METRIC } from './rebate-volume';
import { assortmentIssues, type AssortmentIssue, type AssortmentTerms } from './rebate-assortment';
import { baseOverlapsInterval } from './rebate-base-period';
import { GROWTH_METRIC, growthIssues, type GrowthIssue, type GrowthTerms } from './rebate-growth';
import type { SettlementInterval } from './rebate-periods';
import {
    validateScale,
    type RebateScaleStep,
    type ScaleIssue,
    type ScaleMethod,
} from './rebate-scale';
import { INTERVALS } from './templates/mechanism-template-codes';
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
    goalPartnerCommitmentUuid: string | null;
    goalAmount: number | null;
    goalSnapshotAmount?: number | null;
    assortment?: AssortmentTerms | null;
    belowFloorAllowed?: boolean | null;
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
    growth?: GrowthTerms | null;
    commitmentTerms?: CommitmentTerms | null;
}

export interface RebateTemplateRules {
    metrics: string[];
    intervals: string[];
    maxRatePercent?: number;
    scaleMethod?: ScaleMethod;
    kind?: string;
    goalKinds?: string[];
    budgetPolicies?: string[];
    joiningModes?: string[];
}

export type DraftIssue =
    | ScaleIssue
    | TermIssue
    | AssortmentIssue
    | GrowthIssue
    | FundingIssue
    | FulfilmentIssue
    | 'COMMITMENT_SCOPE_CONFLICT'
    | 'BASE_PERIOD_OVERLAP'
    | 'PERIOD_INVALID'
    | 'CURRENCY_INVALID'
    | 'METRIC_NOT_ALLOWED'
    | 'INTERVAL_NOT_ALLOWED'
    | GoalIssue
    | 'LIMIT_INVALID'
    | 'GOAL_AMOUNT_INVALID'
    | 'RATE_ABOVE_TEMPLATE_MAXIMUM'
    | 'VOLUME_GOAL_NOT_ALLOWED'
    | 'NOTICE_PERIOD'
    | 'VERSION_MISMATCH';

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
    const wholePeriod = draft.metric === FULFILMENT_METRIC && draft.settlementInterval !== 'end';
    if (wholePeriod || !rules.intervals.includes(draft.settlementInterval)) {
        issues.add('INTERVAL_NOT_ALLOWED');
    }
    if (goalIsAmbiguous(draft.goalPartnerCommitmentUuid, draft.goalAmount)) {
        issues.add('GOAL_AMBIGUOUS');
    }
    // No money goal stands beside a kilogram scale.
    const goal = draft.goalAmount !== null || !!draft.goalPartnerCommitmentUuid;
    if (draft.metric === VOLUME_METRIC && goal) issues.add('VOLUME_GOAL_NOT_ALLOWED');
    if (draft.goalAmount !== null && !wholePositive(draft.goalAmount))
        issues.add('GOAL_AMOUNT_INVALID');
    if (draft.limitAmount !== null && !wholePositive(draft.limitAmount))
        issues.add('LIMIT_INVALID');
    fulfilmentIssues(draft).forEach(issue => issues.add(issue));
    assortmentIssues(draft).forEach(issue => issues.add(issue));
    growthIssues(draft).forEach(issue => issues.add(issue));
    fundingIssues(draft).forEach(issue => issues.add(issue));
    if (
        draft.metric === GROWTH_METRIC &&
        INTERVALS.includes(draft.settlementInterval) &&
        draft.growth &&
        !issues.has('PERIOD_INVALID') &&
        !issues.has('INTERVAL_NOT_ALLOWED') &&
        baseOverlapsInterval(
            draft.growth.basePeriod,
            draft.periodFrom,
            draft.periodTo,
            draft.settlementInterval as SettlementInterval,
        )
    ) {
        issues.add('BASE_PERIOD_OVERLAP');
    }
    const ceiling = rules.maxRatePercent;
    if (ceiling !== undefined && draft.scale.some(step => step.ratePercent > ceiling)) {
        issues.add('RATE_ABOVE_TEMPLATE_MAXIMUM');
    }
    return [...issues];
}
