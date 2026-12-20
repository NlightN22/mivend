import { describe, expect, it } from 'vitest';

import { enforcementOf } from '../../policy-enforcement';
import { cleanRules, validatePolicyDraft, type PolicyDraft } from '../../policy-validate';
import { COMPATIBILITY_MODES, LIMIT_TYPES, type CompatibilityRules } from '../../types';

const draft = (over: Partial<PolicyDraft> = {}): PolicyDraft => ({
    name: 'Cap',
    validFrom: '2027-01-01',
    validTo: '2027-12-31',
    precedence: 0,
    scope: { customerKind: 'all', customerIds: [], productKind: 'all', facetValueIds: [] },
    rules: { mode: 'largest-benefit' },
    ...over,
});
const fields = (kind: 'compatibility' | 'limit', over: Partial<PolicyDraft>): string[] =>
    validatePolicyDraft(kind, draft(over)).map(i => i.field);

describe('validatePolicyDraft', () => {
    it('accepts the default compatibility rule', () => {
        expect(validatePolicyDraft('compatibility', draft())).toEqual([]);
    });

    it('refuses an impossible or inverted period', () => {
        expect(fields('compatibility', { validFrom: '2027-02-30' })).toEqual(['validFrom']);
        expect(fields('compatibility', { validTo: '2026-01-01' })).toEqual(['validTo']);
    });

    it('requires an explicit choice behind a narrowed scope', () => {
        const scope = {
            customerKind: 'partners' as const,
            customerIds: [],
            productKind: 'facet-values' as const,
            facetValueIds: [],
        };
        expect(fields('compatibility', { scope })).toEqual(['customers', 'products']);
    });

    it('requires every step once for a priority order', () => {
        expect(
            fields('compatibility', { rules: { mode: 'priority', stepOrder: ['marketing'] } }),
        ).toEqual(['stepOrder']);
        expect(
            fields('compatibility', {
                rules: { mode: 'priority', stepOrder: ['marketing', 'marketing', 'operative'] },
            }),
        ).toEqual(['stepOrder']);
    });

    it('requires the value of a limit and its behaviour on exhaustion, except for a rate cap', () => {
        expect(fields('limit', { rules: { type: 'total-budget' } })).toEqual([
            'amount',
            'onExhaustion',
        ]);
        expect(fields('limit', { rules: { type: 'rate-cap', percent: 101 } })).toEqual(['percent']);
        expect(fields('limit', { rules: { type: 'rate-cap', percent: 10 } })).toEqual([]);
    });

    it('drops values the chosen type does not use', () => {
        expect(cleanRules('limit', { type: 'rate-cap', percent: 5, amount: 100 })).toEqual({
            type: 'rate-cap',
            percent: 5,
        });
    });
});

describe('enforcementOf', () => {
    it('reports only what the price calculation really does as applied', () => {
        expect(
            COMPATIBILITY_MODES.filter(
                m => enforcementOf('compatibility', { mode: m }) === 'applied',
            ),
        ).toEqual(['largest-benefit', 'priority', 'cap', 'stacking']);
        expect(LIMIT_TYPES.filter(type => enforcementOf('limit', { type }) === 'applied')).toEqual([
            'rate-cap',
        ]);
    });
});

describe('stacking cap', () => {
    const stepOrder = ['special-terms', 'marketing', 'operative'] as const;
    const stacking = (capPercent?: number): CompatibilityRules => ({
        mode: 'stacking' as const,
        stepOrder: [...stepOrder],
        capPercent,
    });

    it('is optional, checked when given and stored only when given', () => {
        expect(fields('compatibility', { rules: stacking() })).toEqual([]);
        expect(fields('compatibility', { rules: stacking(101) })).toEqual(['capPercent']);
        expect(cleanRules('compatibility', stacking())).not.toHaveProperty('capPercent');
        expect(cleanRules('compatibility', stacking(15))).toHaveProperty('capPercent', 15);
        expect(enforcementOf('compatibility', stacking())).toBe('applied');
    });
});
