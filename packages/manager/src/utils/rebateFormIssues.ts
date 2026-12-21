import { ASSORTMENT_METRIC, assortmentInputIssues } from './rebateAssortment';
import type { RebateProgramForm } from './rebateProgramDraft';
import { GROWTH_METRIC, growthInputIssues, growthStepInput } from './rebateGrowth';
import { TERM_ISSUE } from './templateTerms';
import { FULFILMENT_METRIC } from './rebateFulfilment';
import { kilogramStep, VOLUME_METRIC } from './rebateVolume';
import {
    thresholdInput,
    toDecimal,
    toMinor,
    type RebateDraftForm,
    type RebateStepForm,
} from './rebateDraft';

export interface FormIssue {
    // Null when the problem belongs to no control on the screen.
    field: string | null;
    code: string;
    kind: 'fill' | 'financial';
}

const fill = (field: string | null, code: string): FormIssue => ({ field, code, kind: 'fill' });

const required = (field: string, value: string): FormIssue[] =>
    value ? [] : [fill(field, 'REQUIRED')];

const amount = (field: string, text: string): FormIssue[] =>
    text.trim() !== '' && toMinor(text) === null ? [fill(field, 'AMOUNT_UNREADABLE')] : [];

const rateInput = (step: RebateStepForm, i = 0): FormIssue[] =>
    !step.rate.trim()
        ? [fill(`step-${i}-rate`, 'REQUIRED')]
        : toDecimal(step.rate, 4) === null
          ? [fill(`step-${i}-rate`, 'RATE_UNREADABLE')]
          : [];

const stepInputs = (steps: RebateStepForm[]): FormIssue[] =>
    steps.flatMap((step, i) => [
        ...(step.threshold.trim()
            ? amount(`step-${i}-threshold`, step.threshold)
            : [fill(`step-${i}-threshold`, 'REQUIRED')]),
        ...rateInput(step, i),
    ]);

// A money goal belongs to a turnover document only.
const goalInput = (form: { metric: string; goalAmount: string }): FormIssue[] =>
    [ASSORTMENT_METRIC, GROWTH_METRIC, VOLUME_METRIC, FULFILMENT_METRIC].includes(form.metric)
        ? []
        : amount('goalAmount', form.goalAmount);

// A growth step starts at a whole percent of growth.
const growthSteps = (steps: RebateStepForm[]): FormIssue[] =>
    steps.flatMap((step, i) => [
        ...(growthStepInput(step.threshold) === null
            ? [
                  fill(
                      `step-${i}-threshold`,
                      step.threshold.trim() ? 'GROWTH_STEP_UNREADABLE' : 'REQUIRED',
                  ),
              ]
            : []),
        ...rateInput(step, i),
    ]);

const volumeSteps = (steps: RebateStepForm[]): FormIssue[] =>
    steps.flatMap((step, i) => [
        ...(kilogramStep(step.threshold) === null
            ? [
                  fill(
                      `step-${i}-threshold`,
                      step.threshold.trim() ? 'KILOGRAM_STEP_UNREADABLE' : 'REQUIRED',
                  ),
              ]
            : []),
        ...rateInput(step, i),
    ]);

// Only what the server refuses anyway; the fields that depend on a template wait until one is chosen.
function termInputs(form: RebateDraftForm | RebateProgramForm): FormIssue[] {
    return [
        ...required('template', form.templateUuid),
        ...required('periodFrom', form.periodFrom),
        ...required('periodTo', form.periodTo),
        ...(form.templateUuid
            ? [...required('metric', form.metric), ...required('interval', form.settlementInterval)]
            : []),
        ...(form.metric === FULFILMENT_METRIC
            ? rateInput(form.steps[0])
            : form.metric === ASSORTMENT_METRIC
              ? [
                    ...rateInput(form.steps[0]),
                    ...assortmentInputIssues(form.assortment).map(i => fill(i.field, i.code)),
                ]
              : form.metric === GROWTH_METRIC
                ? [
                      ...growthSteps(form.steps),
                      ...('growth' in form
                          ? growthInputIssues(form.growth).map(i => fill(i.field, i.code))
                          : []),
                  ]
                : form.metric === VOLUME_METRIC
                  ? volumeSteps(form.steps)
                  : stepInputs(form.steps)),
    ];
}

export const agreementInputIssues = (form: RebateDraftForm): FormIssue[] => [
    ...termInputs(form),
    ...(form.metric === FULFILMENT_METRIC ? required('goal', form.goalPartnerCommitmentUuid) : []),
    ...amount('limit', form.limit),
    ...goalInput(form),
];

const limitInput = (field: string, none: boolean, text: string): FormIssue[] => {
    if (none) return [];
    return text.trim() ? amount(field, text) : [fill(field, 'LIMIT_EMPTY')];
};

export const programInputIssues = (form: RebateProgramForm): FormIssue[] => [
    ...termInputs(form),
    ...(form.templateUuid
        ? [...required('goalKind', form.goalKind), ...required('budgetPolicy', form.budgetPolicy)]
        : []),
    ...limitInput('eachLimit', form.noEachLimit, form.eachLimit),
    ...limitInput('totalLimit', form.noTotalLimit, form.totalLimit),
    ...goalInput(form),
];

export const isUnreadable = (issues: FormIssue[]): boolean =>
    issues.some(i => i.code.endsWith('_UNREADABLE'));

// The server names the rule, not the row: the rows that break it are found here to point at them.
function stepFields(code: string, steps: RebateStepForm[], metric: string): string[] {
    const rates = steps.map(s => toDecimal(s.rate, 4) ?? NaN);
    const thresholds = steps.map(s => thresholdInput(metric, s.threshold) ?? NaN);
    const rows = (suffix: string, broken: (i: number) => boolean): string[] =>
        steps.flatMap((_, i) => (broken(i) ? [`step-${i}-${suffix}`] : []));
    if (code === 'RATE_OUT_OF_RANGE') return rows('rate', i => !(rates[i] > 0 && rates[i] <= 100));
    if (code === 'RATE_NOT_RISING') return rows('rate', i => i > 0 && rates[i] < rates[i - 1]);
    if (code === 'NOT_ASCENDING')
        return rows('threshold', i => i > 0 && thresholds[i] <= thresholds[i - 1]);
    return [];
}

const SCALE_CODES = [
    'EMPTY',
    'NEGATIVE_THRESHOLD',
    'RATE_OUT_OF_RANGE',
    'RATE_NOT_RISING',
    'NOT_ASCENDING',
];

const FIELD_OF_CODE: Record<string, string> = {
    PERIOD_INVALID: 'periodTo',
    METRIC_NOT_ALLOWED: 'metric',
    INTERVAL_NOT_ALLOWED: 'interval',
    GOAL_KIND_NOT_ALLOWED: 'goalKind',
    BUDGET_POLICY_NOT_ALLOWED: 'budgetPolicy',
    GOAL_AMBIGUOUS: 'goal',
    COMMITMENT_REQUIRED: 'goal',
    FULFILMENT_SCALE_INVALID: 'scale',
    GOAL_COMMITMENT_NOT_FOUND: 'goal',
    GOAL_COMMITMENT_NOT_EFFECTIVE: 'goal',
    GOAL_COMMITMENT_UNCOMPARABLE: 'goal',
    GOAL_COMMITMENT_PERIOD: 'goal',
    GOAL_AMOUNT_INVALID: 'goalAmount',
    ASSORTMENT_REQUIRED: 'assortmentItems',
    ASSORTMENT_ITEMS_INVALID: 'assortmentItems',
    ASSORTMENT_ITEM_UNKNOWN: 'assortmentItems',
    ASSORTMENT_TARGET_INVALID: 'assortmentTarget',
    ASSORTMENT_SCALE_INVALID: 'scale',
    GROWTH_TERMS_MISSING: 'growthBasePeriod',
    BASE_PERIOD_KIND_INVALID: 'growthBasePeriod',
    BASE_PERIOD_OVERLAP: 'growthBasePeriod',
    MINIMUM_BASE_INVALID: 'growthMinimumBase',
    GROWTH_SCALE_INVALID: 'scale',
};

function serverIssues(
    codes: string[],
    steps: RebateStepForm[],
    limitField: () => string,
    termFields: Record<string, string>,
    metric: string,
): FormIssue[] {
    return codes.flatMap((code): FormIssue[] => {
        const term = TERM_ISSUE.exec(code);
        if (term) return [fill(termFields[term[1]] ?? null, code)];
        if (code === 'RATE_ABOVE_TEMPLATE_MAXIMUM')
            return [{ field: 'scale', code, kind: 'financial' }];
        if (code === 'LIMIT_INVALID') return [fill(limitField(), code)];
        if (SCALE_CODES.includes(code)) {
            const rows = stepFields(code, steps, metric);
            return (rows.length ? rows : ['scale']).map(field => fill(field, code));
        }
        return [fill(FIELD_OF_CODE[code] ?? null, code)];
    });
}

const AGREEMENT_TERMS = {
    INTERVAL: 'interval',
    RATE: 'scale',
    GOAL: 'goal',
    COMMITMENT: 'goal',
    LIMIT: 'limit',
};
const PROGRAM_TERMS = {
    INTERVAL: 'interval',
    RATE: 'scale',
    GOAL: 'goalAmount',
    LIMIT_EACH: 'eachLimit',
    LIMIT_PROGRAM: 'totalLimit',
};

export const agreementServerIssues = (codes: string[], form: RebateDraftForm): FormIssue[] =>
    serverIssues(codes, form.steps, () => 'limit', AGREEMENT_TERMS, form.metric);

export const programServerIssues = (codes: string[], form: RebateProgramForm): FormIssue[] =>
    serverIssues(
        codes,
        form.steps,
        () => {
            const bad = (none: boolean, text: string): boolean =>
                !none && !((toMinor(text) ?? 0) > 0);
            return !bad(form.noEachLimit, form.eachLimit) && bad(form.noTotalLimit, form.totalLimit)
                ? 'totalLimit'
                : 'eachLimit';
        },
        PROGRAM_TERMS,
        form.metric,
    );
