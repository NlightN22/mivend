import { emptyFunding, fundingFormFrom, fundingToInput, type FundingForm } from './rebateFunding';
import type { SaveRebateProgramDraftInput } from '../api/generated/graphql';
import type { RebateProgram, RebateProgramTemplate } from '../api/rebateProgram';
import {
    ASSORTMENT_METRIC,
    assortmentFormFrom,
    assortmentToInput,
    emptyAssortment,
    type AssortmentForm,
} from './rebateAssortment';
import {
    fromMinor,
    toDecimal,
    toMinor,
    type RebateStepForm,
    thresholdForm,
    thresholdInput,
} from './rebateDraft';
import {
    emptyGrowth,
    GROWTH_METRIC,
    growthFormFrom,
    growthToInput,
    type GrowthForm,
} from './rebateGrowth';
import { VOLUME_METRIC } from './rebateVolume';
import { applyProgramRules } from './templateTerms';

// Only the single threshold is a figure of the programme; the other goal kinds set it per participant.
export const ownGoal = (goalKind: string): boolean => goalKind === 'threshold' || goalKind === '';

export interface RebateProgramForm {
    uuid: string | null;
    expectedVersion: number | null;
    templateUuid: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    steps: RebateStepForm[];
    eachLimit: string;
    noEachLimit: boolean;
    totalLimit: string;
    noTotalLimit: boolean;
    goalKind: string;
    goalAmount: string;
    budgetPolicy: string;
    assortment: AssortmentForm;
    growth: GrowthForm;
    requiresAcceptance: boolean;
    funding: FundingForm;
    // Stored by the server but not enforced and not shown: carried through a save unchanged.
    basePeriodFrom: string | null;
    basePeriodTo: string | null;
    zeroBaseAllowed: boolean;
}

export const emptyProgramForm = (): RebateProgramForm => ({
    uuid: null,
    expectedVersion: null,
    templateUuid: '',
    periodFrom: '',
    periodTo: '',
    settlementInterval: '',
    metric: '',
    steps: [{ threshold: '0', rate: '' }],
    eachLimit: '',
    noEachLimit: true,
    totalLimit: '',
    noTotalLimit: true,
    goalKind: '',
    goalAmount: '',
    budgetPolicy: '',
    assortment: emptyAssortment(),
    growth: emptyGrowth(),
    requiresAcceptance: false,
    funding: emptyFunding(),
    basePeriodFrom: null,
    basePeriodTo: null,
    zeroBaseAllowed: false,
});

export const programFormFrom = (p: RebateProgram): RebateProgramForm => ({
    uuid: p.uuid,
    expectedVersion: p.version,
    templateUuid: p.templateUuid,
    periodFrom: p.periodFrom,
    periodTo: p.periodTo,
    settlementInterval: p.settlementInterval,
    metric: p.metric,
    steps: p.scale.map(s => ({
        threshold: thresholdForm(p.metric, s.threshold),
        rate: String(s.ratePercent),
    })),
    eachLimit: fromMinor(p.limitPerParticipant),
    noEachLimit: p.limitPerParticipant === null,
    totalLimit: fromMinor(p.limitProgram),
    noTotalLimit: p.limitProgram === null,
    goalKind: p.goalKind,
    goalAmount: fromMinor(p.goalAmount),
    budgetPolicy: p.budgetPolicy,
    assortment: assortmentFormFrom(p.assortment),
    growth: growthFormFrom(p.growth),
    requiresAcceptance: p.requiresAcceptance,
    funding: fundingFormFrom(p),
    basePeriodFrom: p.basePeriodFrom,
    basePeriodTo: p.basePeriodTo,
    zeroBaseAllowed: p.zeroBaseAllowed,
});

// A template that offers one value chooses it for the person; a value it does not allow is dropped.
export function applyProgramTemplate(form: RebateProgramForm, tpl: RebateProgramTemplate): void {
    const pick = (value: string, allowed: string[]): string =>
        allowed.includes(value) ? value : allowed.length === 1 ? allowed[0] : '';
    form.metric = pick(form.metric, tpl.metrics);
    form.settlementInterval = pick(form.settlementInterval, tpl.intervals);
    form.goalKind = pick(form.goalKind, tpl.goalKinds);
    form.budgetPolicy = pick(form.budgetPolicy, tpl.budgetPolicies);
    applyProgramRules(form, tpl.fieldRules);
}

export type ProgramInputResult =
    | { input: SaveRebateProgramDraftInput }
    | { error: 'NUMBER_UNREADABLE' | 'LIMIT_EMPTY' };

// A limit is either explicitly none or a whole amount; the server judges the rest (scale, period, template rules).
function limitOf(none: boolean, text: string): { value: number | null } | null {
    if (none) return { value: null };
    const value = toMinor(text);
    return value === null ? null : { value };
}

export function programFormToInput(form: RebateProgramForm, currency: string): ProgramInputResult {
    if (
        (!form.noEachLimit && !form.eachLimit.trim()) ||
        (!form.noTotalLimit && !form.totalLimit.trim())
    )
        return { error: 'LIMIT_EMPTY' };
    const byItems = form.metric === ASSORTMENT_METRIC;
    const growing = form.metric === GROWTH_METRIC;
    const growth = growing ? growthToInput(form.growth) : null;
    const steps = byItems ? [{ threshold: '0', rate: form.steps[0].rate }] : form.steps;
    const noGoal = byItems || growing || form.metric === VOLUME_METRIC || !ownGoal(form.goalKind);
    const goalText = noGoal ? '' : form.goalAmount.trim();
    const scale = steps.map(s => ({
        threshold: thresholdInput(form.metric, s.threshold),
        ratePercent: toDecimal(s.rate, 4),
    }));
    const each = limitOf(form.noEachLimit, form.eachLimit);
    const total = limitOf(form.noTotalLimit, form.totalLimit);
    const goal = goalText === '' ? { value: null } : { value: toMinor(goalText) };
    const funding = fundingToInput(form.funding);
    if (
        scale.some(s => s.threshold === null || s.ratePercent === null) ||
        !each ||
        !total ||
        (goalText !== '' && goal.value === null) ||
        (growing && growth === null) ||
        !funding
    )
        return { error: 'NUMBER_UNREADABLE' };
    return {
        input: {
            uuid: form.uuid,
            expectedVersion: form.expectedVersion,
            templateUuid: form.templateUuid,
            currency,
            periodFrom: form.periodFrom,
            periodTo: form.periodTo,
            settlementInterval: form.settlementInterval,
            metric: form.metric,
            scale: scale.map(s => ({
                threshold: s.threshold as number,
                ratePercent: s.ratePercent as number,
            })),
            limitPerParticipant: each.value,
            limitProgram: total.value,
            goalKind: form.goalKind,
            goalAmount: goal.value,
            assortment: byItems ? assortmentToInput(form.assortment) : null,
            growth,
            basePeriodFrom: form.basePeriodFrom,
            basePeriodTo: form.basePeriodTo,
            zeroBaseAllowed: form.zeroBaseAllowed,
            budgetPolicy: form.budgetPolicy,
            requiresAcceptance: form.requiresAcceptance,
            ...funding,
        },
    };
}
