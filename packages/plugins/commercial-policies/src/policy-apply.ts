import type {
    CompatibilityRules,
    LimitRules,
    PolicyKind,
    PolicyRules,
    PolicyScope,
    PriceStep,
} from './types';

export interface PolicyRef {
    number: string;
    version: number;
}

export interface ActivePolicy extends PolicyRef {
    uuid: string;
    kind: PolicyKind;
    precedence: number;
    publishedAt: Date;
    scope: PolicyScope;
    rules: PolicyRules;
}

export interface SubjectFacts {
    // The counterparty's group and all its ancestors.
    groupIds: ReadonlySet<string>;
    partnerUuids: ReadonlySet<string>;
    facetValues: ReadonlyArray<{ facetCode: string; valueCode: string }>;
}

export interface PriceRules {
    priority: { order: PriceStep[]; policy: PolicyRef } | null;
    cap: { percent: number; policy: PolicyRef } | null;
    stacking?: { order: PriceStep[]; policy: PolicyRef };
}

export const NO_PRICE_RULES: PriceRules = { priority: null, cap: null };

export function scopeMatches(scope: PolicyScope, facts: SubjectFacts): boolean {
    const { customers, products } = scope;
    const customerMatches =
        customers.kind === 'all' ||
        customers.refs.some(ref =>
            customers.kind === 'partners'
                ? facts.partnerUuids.has(ref.id)
                : facts.groupIds.has(ref.id),
        );
    if (!customerMatches) return false;
    return (
        products.kind === 'all' ||
        products.refs.some(ref =>
            facts.facetValues.some(
                v => v.facetCode === ref.facetCode && v.valueCode === ref.valueCode,
            ),
        )
    );
}

const byPrecedence = (a: ActivePolicy, b: ActivePolicy): number =>
    b.precedence - a.precedence || b.publishedAt.getTime() - a.publishedAt.getTime();

const refOf = (p: ActivePolicy): PolicyRef => ({ number: p.number, version: p.version });

// One compatibility policy governs (highest precedence); every applicable rate cap holds, so the lowest wins.
export function priceRulesFor(policies: ActivePolicy[], facts: SubjectFacts): PriceRules {
    const applicable = policies.filter(p => scopeMatches(p.scope, facts)).sort(byPrecedence);
    const compatibility = applicable.find(p => p.kind === 'compatibility');
    const mode = compatibility && (compatibility.rules as CompatibilityRules);
    const priority =
        compatibility && mode?.mode === 'priority' && mode.stepOrder
            ? { order: mode.stepOrder, policy: refOf(compatibility) }
            : null;
    const stacking =
        compatibility && mode?.mode === 'stacking' && mode.stepOrder
            ? { order: mode.stepOrder, policy: refOf(compatibility) }
            : null;
    const caps: NonNullable<PriceRules['cap']>[] = [];
    const capped = mode?.mode === 'cap' || mode?.mode === 'stacking';
    if (compatibility && capped && mode.capPercent != null) {
        caps.push({ percent: mode.capPercent, policy: refOf(compatibility) });
    }
    for (const p of applicable) {
        const rules = p.rules as LimitRules;
        if (p.kind === 'limit' && rules.type === 'rate-cap' && rules.percent !== undefined) {
            caps.push({ percent: rules.percent, policy: refOf(p) });
        }
    }
    const cap = caps.reduce<PriceRules['cap']>(
        (low, c) => (low === null || c.percent < low.percent ? c : low),
        null,
    );
    return stacking ? { priority, cap, stacking } : { priority, cap };
}

export interface PriceDecision {
    percent: number | null;
    // The step the percent was taken from; null when no step offered one.
    step: PriceStep | null;
    // The percent before the cap, when the cap cut it.
    uncappedPercent: number | null;
    // Stacking only: the steps applied in order, each with the total percent reached after it (before the cap).
    stacked?: { step: PriceStep; total: number }[];
}

// Discounts apply one after another on the reduced price: 10 then 5 is 14.5 in total.
function stackSteps(
    offered: (step: PriceStep) => number | null,
    order: PriceStep[],
): NonNullable<PriceDecision['stacked']> {
    let total = 0;
    const applied: NonNullable<PriceDecision['stacked']> = [];
    for (const step of order) {
        const percent = offered(step) ?? 0;
        if (percent <= 0) continue;
        total = Math.round((total + percent - (total * percent) / 100) * 1e6) / 1e6;
        applied.push({ step, total });
    }
    return applied;
}

// Without rules this is the owner's rule: the largest percent wins. A markup (negative) never competes with a discount.
export function decidePercent(
    byStep: Partial<Record<PriceStep, number | null>>,
    rules: PriceRules,
): PriceDecision {
    const offered = (step: PriceStep): number | null => byStep[step] ?? null;
    let chosen: PriceStep | null =
        rules.priority?.order.find(step => (offered(step) ?? 0) > 0) ?? null;
    if (chosen === null) {
        for (const step of ['operative', 'marketing', 'special-terms'] as const) {
            const percent = offered(step);
            if (percent !== null && (chosen === null || percent > offered(chosen)!)) chosen = step;
        }
    }
    if (chosen === null) return { percent: null, step: null, uncappedPercent: null };
    const stacked = rules.stacking ? stackSteps(offered, rules.stacking.order) : [];
    const percent = stacked.at(-1)?.total ?? offered(chosen)!;
    const applied = stacked.length ? { stacked } : {};
    if (rules.cap && percent > rules.cap.percent) {
        return { percent: rules.cap.percent, step: chosen, uncappedPercent: percent, ...applied };
    }
    return { percent, step: chosen, uncappedPercent: null, ...applied };
}
