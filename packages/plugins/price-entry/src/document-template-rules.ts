import type { LadderScale, TemplateLadder } from '@mivend/plugin-rebate';

import { toMinor, type FieldRule } from './document-template-values';

export type TemplatedKind = 'special-terms' | 'marketing-activity';
export const TEMPLATED_KINDS: TemplatedKind[] = ['special-terms', 'marketing-activity'];

// The kinds of benefit each document can express, by the template mechanic that allows it.
const BENEFITS: Record<TemplatedKind, Array<[benefitType: string, mechanic: string]>> = {
    'special-terms': [
        ['additional-discount', 'extra-discount-percent'],
        ['final-discount', 'total-discount-from-list'],
        ['fixed-price', 'fixed-price'],
        ['markup', 'markup'],
    ],
    'marketing-activity': [
        ['additional-discount', 'extra-discount-percent'],
        ['ladder', 'volume-threshold'],
        ['gift', 'buy-x-get-y'],
        ['bundle', 'bundle'],
    ],
};

// The template fields a document can carry; period and scope are always chosen, so they can only be asked for.
const SUPPORTED: Record<TemplatedKind, string[]> = {
    'special-terms': ['period', 'scope', 'commitment', 'discountPercent', 'fixedPrice', 'basis'],
    'marketing-activity': ['period', 'scope', 'discountPercent', 'basis', 'budget'],
};

// They matter only for the benefit they describe, so a document without it ignores them.
const BENEFIT_FIELDS = ['discountPercent', 'fixedPrice', 'fixedAmount'];

const fixes = (rule: FieldRule): boolean =>
    rule.presence === 'locked' || (rule.presence === 'hidden' && !!rule.default?.trim());

// A ladder, a gift and a bundle carry their own figures in the mechanic, so the percent field does not apply to them.
const QUANTITY_BENEFITS = ['ladder', 'gift', 'bundle'];

// A document cannot exist without its percent or price, so hiding it with no value rules that kind of benefit out.
export function benefitTypesOf(
    kind: TemplatedKind,
    mechanics: readonly string[],
    fieldRules: readonly FieldRule[],
): string[] {
    const hidden = (field: string): boolean =>
        fieldRules.some(r => r.field === field && r.presence === 'hidden' && !fixes(r));
    return BENEFITS[kind]
        .filter(([, mechanic]) => mechanics.includes(mechanic))
        .map(([type]) => type)
        .filter(
            type =>
                QUANTITY_BENEFITS.includes(type) ||
                !hidden(type === 'fixed-price' ? 'fixedPrice' : 'discountPercent'),
        );
}

// False when a rule asks for something the form cannot enter: such a template must not be used at all.
export function isUsable(
    kind: TemplatedKind,
    mechanics: readonly string[],
    fieldRules: readonly FieldRule[],
): boolean {
    if (benefitTypesOf(kind, mechanics, fieldRules).length === 0) return false;
    return fieldRules.every(rule => {
        if (BENEFIT_FIELDS.includes(rule.field)) return true;
        if (rule.presence !== 'required' && !fixes(rule)) return true;
        if (!SUPPORTED[kind].includes(rule.field)) return false;
        const unsettable = ['period', 'scope', 'commitment'].includes(rule.field);
        return !(unsettable && fixes(rule));
    });
}

export interface TemplatedInput {
    benefitType?: string | null;
    percent?: number | null;
    fixedPrice?: number | null;
    contractCommitmentId?: unknown;
    justification?: string | null;
    budget?: number | null;
    ladder?: LadderScale | null;
    counterpartyIds?: ReadonlyArray<unknown> | null;
    partnerId?: unknown;
}

interface FieldAccess {
    key: keyof TemplatedInput;
    // Template numbers are in major units, the document keeps money in minor units.
    scale: (value: number) => number;
    numeric: boolean;
    applies: (benefitType: string) => boolean;
}

const always = (): boolean => true;
const asIs = (value: number): number => value;

const ACCESS: Record<string, FieldAccess> = {
    discountPercent: {
        key: 'percent',
        scale: asIs,
        numeric: true,
        applies: type => type !== 'fixed-price' && !QUANTITY_BENEFITS.includes(type),
    },
    fixedPrice: {
        key: 'fixedPrice',
        scale: toMinor,
        numeric: true,
        applies: type => type === 'fixed-price',
    },
    budget: { key: 'budget', scale: toMinor, numeric: true, applies: always },
    basis: { key: 'justification', scale: asIs, numeric: false, applies: always },
    commitment: { key: 'contractCommitmentId', scale: asIs, numeric: false, applies: always },
};

export interface TemplateIssue {
    code: 'REQUIRED' | 'LOCKED' | 'HIDDEN' | 'RANGE' | 'BENEFIT';
    field: string;
}

const present = (value: unknown, numeric: boolean): boolean =>
    value !== null &&
    value !== undefined &&
    String(value).trim() !== '' &&
    !(numeric && value === 0);

const sameLadder = (a: LadderScale, b: LadderScale): boolean =>
    a.metric === b.metric &&
    a.steps.length === b.steps.length &&
    a.steps.every(
        (s, i) => s.threshold === b.steps[i].threshold && s.percent === b.steps[i].percent,
    );

// The template's steps are the default, or the only ones allowed when locked; its percent range bounds every step.
export function applyLadder<T extends TemplatedInput>(
    template: TemplateLadder | null | undefined,
    fieldRules: readonly FieldRule[],
    input: T,
): { input: T & { ladder: LadderScale | null }; issues: TemplateIssue[] } {
    const issues: TemplateIssue[] = [];
    const given = input.ladder ?? null;
    const own = template ? { metric: template.metric, steps: template.steps } : null;
    if (template?.locked && own && given && !sameLadder(own, given)) {
        issues.push({ code: 'LOCKED', field: 'ladder' });
    }
    const ladder = template?.locked ? own : (given ?? own);
    const rule = fieldRules.find(r => r.field === 'discountPercent');
    const outside = ladder?.steps.some(
        s =>
            (rule?.min != null && s.percent < rule.min) ||
            (rule?.max != null && s.percent > rule.max),
    );
    if (outside) issues.push({ code: 'RANGE', field: 'ladder' });
    return { input: { ...input, ladder }, issues };
}

// Fills the defaults and reports every rule the input breaks; a draft is not asked for what is still missing.
export function applyRules<T extends TemplatedInput>(
    kind: TemplatedKind,
    mechanics: readonly string[],
    fieldRules: readonly FieldRule[],
    input: T,
    mode: 'draft' | 'submit',
    hasScope = false,
): { input: T; issues: TemplateIssue[] } {
    const issues: TemplateIssue[] = [];
    const named = !!input.partnerId || (input.counterpartyIds?.length ?? 0) > 0;
    const next = { ...input } as unknown as Record<string, unknown>;
    const benefitType = input.benefitType ?? 'additional-discount';
    if (!benefitTypesOf(kind, mechanics, fieldRules).includes(benefitType)) {
        issues.push({ code: 'BENEFIT', field: 'benefitType' });
    }
    for (const rule of fieldRules) {
        if (rule.field === 'scope') {
            if (rule.presence === 'required' && mode === 'submit' && !named && !hasScope) {
                issues.push({ code: 'REQUIRED', field: 'scope' });
            }
            continue;
        }
        const access = ACCESS[rule.field];
        if (!access || !SUPPORTED[kind].includes(rule.field) || !access.applies(benefitType)) {
            continue;
        }
        const issue = (code: TemplateIssue['code']): void => {
            issues.push({ code, field: rule.field });
        };
        // Template figures give the size of a markup; the document keeps it as a negative percent.
        const sign = benefitType === 'markup' && access.key === 'percent' ? -1 : 1;
        const text = rule.default?.trim() || null;
        const fallback =
            text === null ? null : access.numeric ? sign * access.scale(Number(text)) : text;
        const given = present(next[access.key], access.numeric);
        if (fixes(rule)) {
            if (given && next[access.key] !== fallback) issue('LOCKED');
            next[access.key] = fallback;
        } else if (rule.presence === 'hidden') {
            // The reason is asked for by the filing itself, so a template cannot take it away.
            if (given && rule.field !== 'basis') issue('HIDDEN');
        } else if (!given && fallback !== null) {
            next[access.key] = fallback;
        }
        const value = next[access.key];
        if (!present(value, access.numeric)) {
            if (rule.presence === 'required' && mode === 'submit') issue('REQUIRED');
        } else if (access.numeric) {
            const low = rule.min !== null && sign * Number(value) < access.scale(rule.min);
            const high = rule.max !== null && sign * Number(value) > access.scale(rule.max);
            if (low || high) issue('RANGE');
        }
    }
    return { input: next as unknown as T, issues };
}
