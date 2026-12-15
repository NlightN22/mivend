import { fromMinor, type RebateDraftForm } from './rebateDraft';
import type { RebateProgramForm } from './rebateProgramDraft';

export interface TemplateRule {
    field: string;
    presence: string;
    default?: string | null;
    min?: number | null;
    max?: number | null;
}

export interface FieldView {
    hidden: boolean;
    locked: boolean;
    required: boolean;
    // Typed form units: whole currency units for money.
    value: string;
    min: string;
    max: string;
}

const MONEY = ['goalAmount', 'limitAmount', 'limitPerParticipant', 'limitProgram'];

export function fieldView(rules: TemplateRule[], field: string): FieldView {
    const rule = rules.find(r => r.field === field);
    const typed = (raw: string | number | null | undefined): string => {
        if (raw === null || raw === undefined) return '';
        return MONEY.includes(field) ? fromMinor(Number(raw)) : String(raw);
    };
    return {
        hidden: rule?.presence === 'hidden',
        locked: rule?.presence === 'locked',
        required: rule?.presence === 'required',
        value: typed(rule?.default),
        min: typed(rule?.min),
        max: typed(rule?.max),
    };
}

const fixed = (view: FieldView): boolean => view.locked || view.hidden;

// A fixed field takes the template value; an open one is only prefilled in a new draft.
const settled = (view: FieldView, current: string, fresh: boolean): string => {
    if (fixed(view)) return view.value;
    return fresh && !current ? view.value : current;
};

function settleShared(
    form: RebateDraftForm | RebateProgramForm,
    rules: TemplateRule[],
    fresh: boolean,
): void {
    const interval = fieldView(rules, 'settlementInterval');
    form.settlementInterval = settled(interval, form.settlementInterval, fresh);
    const rate = fieldView(rules, 'ratePercent');
    if (fixed(rate) && !rate.value) return;
    for (const step of form.steps) step.rate = settled(rate, step.rate, fresh);
}

export function applyAgreementRules(form: RebateDraftForm, rules: TemplateRule[]): void {
    const fresh = !form.uuid;
    settleShared(form, rules, fresh);
    const limit = fieldView(rules, 'limitAmount');
    form.limit = settled(limit, form.limit, fresh);
    const goal = fieldView(rules, 'goalAmount');
    if (fixed(goal) && goal.value) form.goalPartnerCommitmentUuid = '';
    form.goalAmount = settled(goal, form.goalAmount, fresh && !form.goalPartnerCommitmentUuid);
    if (fixed(fieldView(rules, 'commitment'))) form.goalPartnerCommitmentUuid = '';
}

// A ceiling or a required limit rules out "no limit"; a fixed one without a value means none.
function settleLimit(
    view: FieldView,
    none: boolean,
    text: string,
    fresh: boolean,
): { none: boolean; text: string } {
    if (fixed(view)) return { none: !view.value, text: view.value };
    const next = settled(view, text, fresh);
    return { none: view.required || view.max ? false : none && !(fresh && next), text: next };
}

export function applyProgramRules(form: RebateProgramForm, rules: TemplateRule[]): void {
    const fresh = !form.uuid;
    settleShared(form, rules, fresh);
    form.goalAmount = settled(fieldView(rules, 'goalAmount'), form.goalAmount, fresh);
    const each = settleLimit(
        fieldView(rules, 'limitPerParticipant'),
        form.noEachLimit,
        form.eachLimit,
        fresh,
    );
    form.noEachLimit = each.none;
    form.eachLimit = each.text;
    const total = settleLimit(
        fieldView(rules, 'limitProgram'),
        form.noTotalLimit,
        form.totalLimit,
        fresh,
    );
    form.noTotalLimit = total.none;
    form.totalLimit = total.text;
}

export const TERM_ISSUE = /^TERM_([A-Z_]+?)_(REQUIRED|FIXED|BELOW_MIN|ABOVE_MAX|UNCOMPARABLE)$/;
