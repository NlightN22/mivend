import type { PolicyVersion } from '../api/commercialPolicies';
import type { SaveCommercialPolicyDraftInput } from '../api/generated/graphql';
import { fromMinor, toDecimal, toMinor } from './rebateDraft';

export type PolicyKind = 'compatibility' | 'limit';

export const PRICE_STEPS = ['special-terms', 'marketing', 'operative'];
export const COMPATIBILITY_MODES = [
    'largest-benefit',
    'priority',
    'cap',
    'stacking',
    'exclusive',
    'best-deal',
    'group-exclusive',
];
export const APPLIED_MODES = ['largest-benefit', 'priority', 'cap', 'stacking'];
export const LIMIT_TYPES = [
    'rate-cap',
    'benefit-cap-order',
    'benefit-cap-partner',
    'benefit-cap-period',
    'total-budget',
    'application-count',
    'min-margin',
];
export const APPLIED_LIMITS = ['rate-cap'];
export const EXHAUSTION = ['block', 'approval', 'stop-benefit', 'forecast-only'];
export const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'neutral'> = {
    draft: 'warning',
    published: 'success',
    retired: 'neutral',
};

export interface PolicyForm {
    name: string;
    validFrom: string;
    validTo: string;
    precedence: string;
    customerKind: string;
    customerIds: string[];
    productKind: string;
    facetValueIds: string[];
    names: Record<string, string>;
    mode: string;
    stepOrder: string[];
    steps: string[];
    capPercent: string;
    type: string;
    percent: string;
    amount: string;
    count: string;
    onExhaustion: string;
}

export const usesPercent = (type: string): boolean => type === 'rate-cap' || type === 'min-margin';
export const usesAmount = (type: string): boolean =>
    type.startsWith('benefit-cap') || type === 'total-budget';

export function blankPolicyForm(): PolicyForm {
    return {
        name: '',
        validFrom: '',
        validTo: '',
        precedence: '0',
        customerKind: 'all',
        customerIds: [],
        productKind: 'all',
        facetValueIds: [],
        names: {},
        mode: 'largest-benefit',
        stepOrder: [...PRICE_STEPS],
        steps: [],
        capPercent: '',
        type: 'rate-cap',
        percent: '',
        amount: '',
        count: '',
        onExhaustion: 'block',
    };
}

const text = (value: number | null | undefined): string =>
    value === null || value === undefined ? '' : String(value);

export function formOfVersion(version: PolicyVersion): PolicyForm {
    const blank = blankPolicyForm();
    const { scope, rules } = version;
    const refs = [...scope.customers.refs, ...scope.products.refs];
    return {
        ...blank,
        name: version.name,
        validFrom: version.validFrom,
        validTo: version.validTo,
        precedence: String(version.precedence),
        customerKind: scope.customers.kind,
        customerIds: scope.customers.refs.map(r => r.id),
        productKind: scope.products.kind,
        facetValueIds: scope.products.refs.map(r => r.id),
        names: Object.fromEntries(refs.map(r => [r.id, r.label])),
        mode: rules.mode ?? blank.mode,
        stepOrder: rules.stepOrder ?? blank.stepOrder,
        steps: rules.steps ?? [],
        capPercent: text(rules.capPercent),
        type: rules.type ?? blank.type,
        percent: text(rules.percent),
        amount: rules.amount === null || rules.amount === undefined ? '' : fromMinor(rules.amount),
        count: text(rules.count),
        onExhaustion: rules.onExhaustion ?? blank.onExhaustion,
    };
}

// The stacking cap is optional: unreadable text is sent out of range, so it is refused and never silently uncapped.
function capOfForm(form: PolicyForm): number | null {
    const cap = toDecimal(form.capPercent, 4);
    return cap === null && form.mode === 'stacking' && form.capPercent.trim() ? -1 : cap;
}

// Unreadable numbers are sent as missing, so the server names the field.
export function inputOfForm(
    kind: PolicyKind,
    form: PolicyForm,
    target: { uuid: string | null; expectedRevision: number | null },
): SaveCommercialPolicyDraftInput {
    const rules =
        kind === 'compatibility'
            ? {
                  mode: form.mode,
                  stepOrder: form.stepOrder,
                  steps: form.steps,
                  capPercent: capOfForm(form),
              }
            : {
                  type: form.type,
                  percent: toDecimal(form.percent, 4),
                  amount: toMinor(form.amount),
                  count: toDecimal(form.count, 1),
                  onExhaustion: form.type === 'rate-cap' ? null : form.onExhaustion,
              };
    return {
        ...target,
        kind,
        name: form.name,
        validFrom: form.validFrom,
        validTo: form.validTo,
        precedence: Math.trunc(Number(form.precedence) || 0),
        scope: {
            customerKind: form.customerKind,
            customerIds: form.customerKind === 'all' ? [] : form.customerIds,
            productKind: form.productKind,
            facetValueIds: form.productKind === 'all' ? [] : form.facetValueIds,
        },
        rules,
    };
}

export interface PolicyIssue {
    field: string;
    code: string;
}

// The server names each refused field as `field:code` after its error code.
export function policyIssues(message: string): { code: string; issues: PolicyIssue[] } | null {
    const found = /COMMERCIAL_POLICY_([A-Z_]+)(?: ([\w:,-]+))?/.exec(message);
    if (!found) return null;
    const issues = (found[2] ?? '')
        .split(',')
        .filter(Boolean)
        .map(pair => {
            const [field, code] = pair.split(':');
            return { field, code };
        });
    return { code: found[1], issues };
}

// Swaps a step with its neighbour; the ends stay where they are.
export function moveStep(order: string[], step: string, by: -1 | 1): string[] {
    const from = order.indexOf(step);
    const to = from + by;
    if (from < 0 || to < 0 || to >= order.length) return order;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
}
