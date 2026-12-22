import type { DocumentTemplate } from '../api/documentTemplates';

// The form key behind each template field; numbers are typed in major units, as the template states them.
export type TemplateKeys = Partial<Record<string, string>>;
export type TemplateForm = Record<string, unknown>;

export interface TemplateFieldState {
    hidden: boolean;
    locked: boolean;
    required: boolean;
    min: number | null;
    max: number | null;
}

const FREE: TemplateFieldState = {
    hidden: false,
    locked: false,
    required: false,
    min: null,
    max: null,
};

const PRICE_FIELDS = ['discountPercent', 'fixedPrice'];

// The percent and the fixed price describe different kinds of benefit; only the chosen one counts.
export function fieldApplies(field: string, benefitType: string): boolean {
    if (!PRICE_FIELDS.includes(field)) return true;
    // A ladder, a gift and a bundle carry their own figures in the mechanic.
    if (['ladder', 'gift', 'bundle'].includes(benefitType)) return false;
    return (field === 'fixedPrice') === (benefitType === 'fixed-price');
}

export function fieldState(template: DocumentTemplate | null, field: string): TemplateFieldState {
    const rule = template?.fieldRules.find(r => r.field === field);
    if (!rule) return FREE;
    const fixed = rule.presence === 'locked' || (rule.presence === 'hidden' && !!rule.default);
    // The filing itself asks for a reason, so a template cannot hide it without giving the text.
    const hidden = rule.presence === 'hidden' && !(field === 'basis' && !rule.default);
    return {
        hidden,
        locked: fixed,
        required: rule.presence === 'required',
        min: rule.min ?? null,
        max: rule.max ?? null,
    };
}

export function applyTemplate(
    template: DocumentTemplate,
    keys: TemplateKeys,
    form: TemplateForm,
    benefitType: string,
): void {
    for (const rule of template.fieldRules) {
        const key = keys[rule.field];
        if (!key || !fieldApplies(rule.field, benefitType)) continue;
        const state = fieldState(template, rule.field);
        if (state.locked || state.hidden) form[key] = rule.default ?? '';
        else if (rule.default && !String(form[key] ?? '').trim()) form[key] = rule.default;
    }
}

// The fields the template fixes or hides that already hold a different value, so applying it replaces them.
export function replacedByTemplate(
    template: DocumentTemplate,
    keys: TemplateKeys,
    form: TemplateForm,
    benefitType: string,
): string[] {
    return template.fieldRules.flatMap(rule => {
        const key = keys[rule.field];
        if (!key || !fieldApplies(rule.field, benefitType)) return [];
        const state = fieldState(template, rule.field);
        if (!state.locked && !state.hidden) return [];
        const current = String(form[key] ?? '').trim();
        return current && current !== String(rule.default ?? '').trim() ? [rule.field] : [];
    });
}

export type TemplateError = 'templateRequired' | 'templateRange';

// What the chosen template finds wrong, by form key; the server repeats every check.
export function templateErrors(
    template: DocumentTemplate | null,
    keys: TemplateKeys,
    form: TemplateForm,
    benefitType: string,
    mode: 'draft' | 'submit',
): Record<string, TemplateError> {
    const errors: Record<string, TemplateError> = {};
    for (const rule of template?.fieldRules ?? []) {
        const key = keys[rule.field];
        if (!key || !fieldApplies(rule.field, benefitType)) continue;
        const state = fieldState(template, rule.field);
        const text = String(form[key] ?? '').trim();
        if (!text) {
            if (state.required && mode === 'submit') errors[key] = 'templateRequired';
            continue;
        }
        const value = Number(text.replace(',', '.'));
        if (!Number.isFinite(value)) continue;
        const low = state.min !== null && value < state.min;
        const high = state.max !== null && value > state.max;
        if (low || high) errors[key] = 'templateRange';
    }
    return errors;
}
