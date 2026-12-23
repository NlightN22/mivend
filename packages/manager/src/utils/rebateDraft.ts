import { emptyFunding, fundingFormFrom, fundingToInput, type FundingForm } from './rebateFunding';
import type { SaveRebateAgreementDraftInput } from '../api/generated/graphql';
import type { RebateAgreement, RebateTemplate } from '../api/rebate';
import {
    ASSORTMENT_METRIC,
    assortmentFormFrom,
    assortmentToInput,
    emptyAssortment,
    type AssortmentForm,
} from './rebateAssortment';
import {
    emptyGrowth,
    GROWTH_METRIC,
    growthFormFrom,
    growthStepInput,
    growthToInput,
    type GrowthForm,
} from './rebateGrowth';
import { FULFILMENT_METRIC, FULFILMENT_THRESHOLD } from './rebateFulfilment';
import { kilogramStep, VOLUME_METRIC } from './rebateVolume';
import { applyAgreementRules } from './templateTerms';

export interface RebateStepForm {
    threshold: string;
    rate: string;
}

export interface RebateDraftForm {
    uuid: string | null;
    expectedVersion: number | null;
    templateUuid: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    steps: RebateStepForm[];
    limit: string;
    goalAmount: string;
    goalPartnerCommitmentUuid: string;
    assortment: AssortmentForm;
    growth: GrowthForm;
    funding: FundingForm;
}

export const emptyDraft = (): RebateDraftForm => ({
    uuid: null,
    expectedVersion: null,
    templateUuid: '',
    periodFrom: '',
    periodTo: '',
    settlementInterval: '',
    metric: '',
    steps: [{ threshold: '0', rate: '' }],
    limit: '',
    goalAmount: '',
    goalPartnerCommitmentUuid: '',
    assortment: emptyAssortment(),
    growth: emptyGrowth(),
    funding: emptyFunding(),
});

// A single published template is the common case: it is chosen for the person, the others stay a choice.
export function pickOnlyTemplate(form: { templateUuid: string }, list: { uuid: string }[]): void {
    if (!form.templateUuid && list.length === 1) form.templateUuid = list[0].uuid;
}

export function applyTemplate(form: RebateDraftForm, tpl: RebateTemplate): void {
    if (!tpl.metrics.includes(form.metric))
        form.metric = tpl.metrics.length === 1 ? tpl.metrics[0] : '';
    if (!tpl.intervals.includes(form.settlementInterval)) form.settlementInterval = '';
    applyAgreementRules(form, tpl.fieldRules);
    // The commitment's whole period is the one evaluation window.
    if (form.metric === FULFILMENT_METRIC) form.settlementInterval = 'end';
}

export const toDecimal = (text: string, places: number): number | null => {
    const clean = text.replace(/\s/g, '').replace(',', '.');
    if (!new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(clean)) return null;
    return Number(clean);
};

// Money is typed in whole currency units with up to two decimals and sent in minor units.
export const toMinor = (text: string): number | null => {
    const value = toDecimal(text, 2);
    return value === null ? null : Math.round(value * 100);
};

export const fromMinor = (minor: number | null): string =>
    minor === null ? '' : String(minor / 100);

// The stored threshold of a step is minor units, whole percents of growth or whole kilograms, by the metric.
export const thresholdInput = (metric: string, text: string): number | null =>
    metric === GROWTH_METRIC
        ? growthStepInput(text)
        : metric === VOLUME_METRIC
          ? kilogramStep(text)
          : toMinor(text);

export const thresholdForm = (metric: string, threshold: number): string =>
    metric === GROWTH_METRIC || metric === VOLUME_METRIC ? String(threshold) : fromMinor(threshold);

export function draftFromAgreement(a: RebateAgreement): RebateDraftForm {
    return {
        uuid: a.uuid,
        expectedVersion: a.version,
        templateUuid: a.templateUuid,
        periodFrom: a.periodFrom,
        periodTo: a.periodTo,
        settlementInterval: a.settlementInterval,
        metric: a.metric,
        steps: a.scale.map(s => ({
            threshold: thresholdForm(a.metric, s.threshold),
            rate: String(s.ratePercent),
        })),
        limit: fromMinor(a.limitAmount),
        goalAmount: fromMinor(a.goalAmount),
        goalPartnerCommitmentUuid: a.goalPartnerCommitmentUuid ?? '',
        assortment: assortmentFormFrom(a.assortment),
        growth: growthFormFrom(a.growth),
        funding: fundingFormFrom(a),
    };
}

// Null when a typed number cannot be read; the server judges everything else (scale, period, template rules).
export function draftToInput(
    form: RebateDraftForm,
    partnerUuid: string,
    currency: string,
): SaveRebateAgreementDraftInput | null {
    // An assortment pays one rate on the whole turnover and has no money goal.
    const byItems = form.metric === ASSORTMENT_METRIC;
    const fulfilling = form.metric === FULFILMENT_METRIC;
    const oneRate = byItems || fulfilling;
    const threshold = fulfilling ? String(FULFILMENT_THRESHOLD) : '0';
    const steps = oneRate ? [{ threshold, rate: form.steps[0].rate }] : form.steps;
    const growing = form.metric === GROWTH_METRIC;
    const scale = steps.map(s => ({
        threshold: fulfilling ? FULFILMENT_THRESHOLD : thresholdInput(form.metric, s.threshold),
        ratePercent: toDecimal(s.rate, 4),
    }));
    const limit = form.limit.trim() === '' ? null : toMinor(form.limit);
    const noGoal = byItems || growing || form.metric === VOLUME_METRIC;
    const goalText = noGoal || fulfilling ? '' : form.goalAmount.trim();
    const growth = growing ? growthToInput(form.growth) : null;
    const goal = goalText === '' ? null : toMinor(goalText);
    const funding = fundingToInput(form.funding);
    const unreadable =
        scale.some(s => s.threshold === null || s.ratePercent === null) ||
        (form.limit.trim() !== '' && limit === null) ||
        (goalText !== '' && goal === null) ||
        (growing && growth === null) ||
        funding === undefined;
    if (unreadable) return null;
    return {
        uuid: form.uuid,
        expectedVersion: form.expectedVersion,
        partnerUuid,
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
        limitAmount: limit,
        goalPartnerCommitmentUuid: noGoal ? null : form.goalPartnerCommitmentUuid || null,
        goalAmount: goal,
        assortment: byItems ? assortmentToInput(form.assortment) : null,
        growth,
        ...funding,
    };
}
