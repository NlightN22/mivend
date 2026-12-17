import { validDay, wholePositive, type RebateTemplateRules } from './rebate-agreement-validate';
import { assortmentIssues, type AssortmentIssue, type AssortmentTerms } from './rebate-assortment';
import { validateScale, type RebateScaleStep, type ScaleIssue } from './rebate-scale';
import type { RebateProgramStatus } from './entities/rebate-program.entity';
import type { TermIssue } from './templates/document-terms';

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
    basePeriodFrom: string | null;
    basePeriodTo: string | null;
    zeroBaseAllowed: boolean;
    budgetPolicy: string;
    requiresAcceptance?: boolean;
}

export type ProgramIssue =
    | ScaleIssue
    | TermIssue
    | AssortmentIssue
    | 'PERIOD_INVALID'
    | 'CURRENCY_INVALID'
    | 'METRIC_NOT_ALLOWED'
    | 'INTERVAL_NOT_ALLOWED'
    | 'GOAL_KIND_NOT_ALLOWED'
    | 'GOAL_AMOUNT_INVALID'
    | 'LIMIT_INVALID'
    | 'BASE_PERIOD_INVALID'
    | 'BUDGET_POLICY_NOT_ALLOWED'
    | 'RATE_ABOVE_TEMPLATE_MAXIMUM';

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
    if (draft.goalAmount !== null && !wholePositive(draft.goalAmount)) {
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
    if (!baseValid(draft)) issues.add('BASE_PERIOD_INVALID');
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

export type JoinIssue = 'GOAL_AMOUNT_INVALID' | 'BASE_AMOUNT_INVALID' | 'GOAL_AMBIGUOUS';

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
