import { fundingIssues, type FundingIssue } from './rebate-funding';
import { validDay, wholePositive, type RebateTemplateRules } from './rebate-agreement-validate';
import { assortmentIssues, type AssortmentIssue, type AssortmentTerms } from './rebate-assortment';
import { validateScale, type RebateScaleStep, type ScaleIssue } from './rebate-scale';
import type { RebateProgramStatus } from './entities/rebate-program.entity';
import type { TermIssue } from './templates/document-terms';
import { GROWTH_METRIC, growthIssues, type GrowthIssue, type GrowthTerms } from './rebate-growth';
import { VOLUME_METRIC } from './rebate-volume';

export interface RebateProgramDraft {
    templateUuid: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    scale: RebateScaleStep[];
    limitPerParticipant: number | null;
    limitProgram: number | null;
    goalKind: string;
    goalAmount: number | null;
    assortment?: AssortmentTerms | null;
    growth?: GrowthTerms | null;
    basePeriodFrom: string | null;
    basePeriodTo: string | null;
    zeroBaseAllowed: boolean;
    budgetPolicy: string;
    requiresAcceptance?: boolean;
    belowFloorAllowed?: boolean;
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
}

export type ProgramIssue =
    | ScaleIssue
    | TermIssue
    | AssortmentIssue
    | GrowthIssue
    | FundingIssue
    | 'PERIOD_INVALID'
    | 'CURRENCY_INVALID'
    | 'METRIC_NOT_ALLOWED'
    | 'INTERVAL_NOT_ALLOWED'
    | 'GOAL_KIND_NOT_ALLOWED'
    | 'GOAL_AMOUNT_INVALID'
    | 'LIMIT_INVALID'
    | 'BASE_PERIOD_INVALID'
    | 'BASE_PERIOD_NOT_FOR_VOLUME'
    | 'BUDGET_POLICY_NOT_ALLOWED'
    | 'RATE_ABOVE_TEMPLATE_MAXIMUM'
    | 'VOLUME_GOAL_NOT_ALLOWED';

// The template carries the allowed metrics, intervals, goal kinds and budget policies; the code only checks the program against them.
export function validateProgram(
    draft: RebateProgramDraft,
    rules: RebateTemplateRules,
): ProgramIssue[] {
    const issues = new Set<ProgramIssue>(validateScale(draft.scale));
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
    if (!(rules.goalKinds ?? []).includes(draft.goalKind)) issues.add('GOAL_KIND_NOT_ALLOWED');
    if (!(rules.budgetPolicies ?? []).includes(draft.budgetPolicy)) {
        issues.add('BUDGET_POLICY_NOT_ALLOWED');
    }
    // No money goal, of the program or of a participant, stands beside a kilogram scale.
    if (
        draft.metric === VOLUME_METRIC &&
        (draft.goalKind !== 'threshold' || draft.goalAmount !== null)
    )
        issues.add('VOLUME_GOAL_NOT_ALLOWED');
    // Only the single threshold is a figure of the program; the other kinds set it per participant.
    const figure = draft.goalAmount;
    if (figure !== null && (draft.goalKind !== 'threshold' || !wholePositive(figure))) {
        issues.add('GOAL_AMOUNT_INVALID');
    }
    const { limitPerParticipant: each, limitProgram: total } = draft;
    if (
        (each !== null && !wholePositive(each)) ||
        (total !== null && !wholePositive(total)) ||
        (each !== null && total !== null && each > total)
    ) {
        issues.add('LIMIT_INVALID');
    }
    assortmentIssues(draft).forEach(issue => issues.add(issue));
    growthIssues({ ...draft, goalPartnerCommitmentUuid: null }).forEach(issue => issues.add(issue));
    fundingIssues(draft).forEach(issue => issues.add(issue));
    if (draft.metric === GROWTH_METRIC && draft.goalKind !== 'threshold')
        issues.add('GOAL_NOT_APPLICABLE');
    if (!baseValid(draft)) issues.add('BASE_PERIOD_INVALID');
    if (draft.metric === VOLUME_METRIC && draft.basePeriodFrom !== null) {
        issues.add('BASE_PERIOD_NOT_FOR_VOLUME');
    }
    const ceiling = rules.maxRatePercent;
    if (ceiling !== undefined && draft.scale.some(step => step.ratePercent > ceiling)) {
        issues.add('RATE_ABOVE_TEMPLATE_MAXIMUM');
    }
    return [...issues];
}

function baseValid(draft: RebateProgramDraft): boolean {
    const { basePeriodFrom: from, basePeriodTo: to } = draft;
    if (from === null && to === null) return true;
    if (from === null || to === null) return false;
    return validDay(from) && validDay(to) && from <= to && to < draft.periodFrom;
}

export type JoinIssue =
    | 'GOAL_AMOUNT_INVALID'
    | 'BASE_AMOUNT_INVALID'
    | 'GOAL_AMBIGUOUS'
    | 'GOAL_AMOUNT_REQUIRED'
    | 'VOLUME_GOAL_NOT_ALLOWED'
    | 'GOAL_COMMITMENT_REQUIRED';

// The goal a participant of this kind of program must bring; the single threshold brings none.
export function goalKindIssues(
    goalKind: string,
    typed: number | null,
    link: string | null | undefined,
): JoinIssue[] {
    if (goalKind === 'commitment') {
        if (typed !== null) return ['GOAL_AMBIGUOUS'];
        return link ? [] : ['GOAL_COMMITMENT_REQUIRED'];
    }
    if (goalKind === 'agreed') {
        if (link) return ['GOAL_AMBIGUOUS'];
        return typed === null ? ['GOAL_AMOUNT_REQUIRED'] : [];
    }
    return [];
}

export function validateJoin(goalAmount: number | null, baseAmount: number | null): JoinIssue[] {
    const issues: JoinIssue[] = [];
    if (goalAmount !== null && !wholePositive(goalAmount)) issues.push('GOAL_AMOUNT_INVALID');
    if (baseAmount !== null && (!Number.isInteger(baseAmount) || baseAmount < 0)) {
        issues.push('BASE_AMOUNT_INVALID');
    }
    return issues;
}

const TRANSITIONS: Record<RebateProgramStatus, RebateProgramStatus[]> = {
    draft: ['approval'],
    approval: ['active', 'draft'],
    active: ['suspended', 'ended'],
    suspended: ['active', 'ended'],
    ended: [],
};

export const canMoveProgram = (from: RebateProgramStatus, to: RebateProgramStatus): boolean =>
    TRANSITIONS[from].includes(to);
