import { describe, expect, it } from 'vitest';

import {
    NO_PRICE_RULES,
    decidePercent,
    priceRulesFor,
    scopeMatches,
    type ActivePolicy,
    type SubjectFacts,
} from '../../policy-apply';
import type { PolicyRules, PolicyScope, PriceStep } from '../../types';

const everyone: PolicyScope = {
    customers: { kind: 'all', refs: [] },
    products: { kind: 'all', refs: [] },
};

const facts: SubjectFacts = {
    groupIds: new Set(['g-child', 'g-root']),
    partnerUuids: new Set(['p-1']),
    facetValues: [{ facetCode: 'category', valueCode: 'bolts' }],
};

let seq = 0;
const policy = (
    kind: 'compatibility' | 'limit',
    rules: PolicyRules,
    over: Partial<ActivePolicy> = {},
): ActivePolicy => ({
    uuid: `u${++seq}`,
    number: `00${seq}`,
    version: 1,
    kind,
    precedence: 0,
    publishedAt: new Date(2026, 0, seq),
    scope: everyone,
    rules,
    ...over,
});

const steps = { operative: 10, marketing: 7, 'special-terms': 5 };
const priority = (order: PriceStep[]) => ({
    priority: { order, policy: { number: '001', version: 1 } },
    cap: null,
});
const cap = (percent: number) => ({
    priority: null,
    cap: { percent, policy: { number: '001', version: 1 } },
});

describe('decidePercent', () => {
    it('takes the largest benefit when no policy is published', () => {
        expect(decidePercent(steps, NO_PRICE_RULES)).toEqual({
            percent: 10,
            step: 'operative',
            uncappedPercent: null,
        });
        expect(decidePercent({}, NO_PRICE_RULES).percent).toBeNull();
    });

    it('lets the first step of the priority order that has a discount win', () => {
        const order: PriceStep[] = ['special-terms', 'marketing', 'operative'];
        expect(decidePercent(steps, priority(order)).percent).toBe(5);
        expect(decidePercent({ ...steps, 'special-terms': null }, priority(order)).percent).toBe(7);
    });

    it('never lets a markup win by priority over a discount', () => {
        const order: PriceStep[] = ['special-terms', 'marketing', 'operative'];
        expect(decidePercent({ ...steps, 'special-terms': -20 }, priority(order)).percent).toBe(7);
        expect(decidePercent({ 'special-terms': -20 }, priority(order)).percent).toBe(-20);
    });

    it('cuts to the cap and keeps what was cut, but leaves smaller values and markups alone', () => {
        expect(decidePercent(steps, cap(8))).toEqual({
            percent: 8,
            step: 'operative',
            uncappedPercent: 10,
        });
        expect(decidePercent(steps, cap(15)).percent).toBe(10);
        expect(decidePercent({ 'special-terms': -5 }, cap(0)).percent).toBe(-5);
    });
});

describe('scopeMatches', () => {
    const ref = (id: string) => ({ id, label: id });

    it('covers a group together with its subgroups and a partner by uuid', () => {
        const group = (id: string): PolicyScope => ({
            ...everyone,
            customers: { kind: 'counterparty-groups', refs: [ref(id)] },
        });
        expect(scopeMatches(group('g-root'), facts)).toBe(true);
        expect(scopeMatches(group('other'), facts)).toBe(false);
        expect(
            scopeMatches(
                { ...everyone, customers: { kind: 'partners', refs: [ref('p-1')] } },
                facts,
            ),
        ).toBe(true);
    });

    it('requires both the customer and the product side', () => {
        const products = (valueCode: string): PolicyScope => ({
            ...everyone,
            products: {
                kind: 'facet-values',
                refs: [{ ...ref('1'), facetCode: 'category', valueCode }],
            },
        });
        expect(scopeMatches(products('bolts'), facts)).toBe(true);
        expect(scopeMatches(products('nuts'), facts)).toBe(false);
    });

    it('does not read an empty list as everything', () => {
        expect(
            scopeMatches({ ...everyone, customers: { kind: 'partners', refs: [] } }, facts),
        ).toBe(false);
    });
});

describe('priceRulesFor', () => {
    const mode = (percent: number) => ({ mode: 'cap' as const, capPercent: percent });

    it('takes one compatibility policy by precedence and the lowest of every applicable rate cap', () => {
        const rules = priceRulesFor(
            [
                policy('compatibility', mode(5), { precedence: 1 }),
                policy(
                    'compatibility',
                    { mode: 'priority', stepOrder: ['marketing', 'operative', 'special-terms'] },
                    { precedence: 9 },
                ),
                policy('limit', { type: 'rate-cap', percent: 30 }),
                policy('limit', { type: 'rate-cap', percent: 12 }),
            ],
            facts,
        );
        expect(rules.priority?.order[0]).toBe('marketing');
        expect(rules.cap?.percent).toBe(12);
    });

    it('ignores a policy whose scope does not cover the subject', () => {
        const outside: PolicyScope = {
            ...everyone,
            customers: { kind: 'partners', refs: [{ id: 'p-2', label: 'other' }] },
        };
        expect(
            priceRulesFor([policy('compatibility', mode(1), { scope: outside })], facts),
        ).toEqual(NO_PRICE_RULES);
    });
});

describe('stacking rules', () => {
    const stepOrder: PriceStep[] = ['special-terms', 'marketing', 'operative'];

    it('takes its optional cap and any rate cap, the lowest one winning', () => {
        const stack = (capPercent?: number): ActivePolicy =>
            policy('compatibility', { mode: 'stacking', stepOrder, capPercent });
        const limit = policy('limit', { type: 'rate-cap', percent: 12 });

        expect(priceRulesFor([stack()], facts)).toMatchObject({
            stacking: { order: stepOrder },
            cap: null,
        });
        expect(priceRulesFor([stack(20), limit], facts).cap?.percent).toBe(12);
        expect(priceRulesFor([stack(8), limit], facts).cap?.percent).toBe(8);
    });
});
