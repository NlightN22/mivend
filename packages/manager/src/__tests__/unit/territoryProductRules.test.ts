import { describe, expect, it } from 'vitest';
import {
    MAX_EXPLICIT_PRODUCTS,
    MAX_RULES,
    draftFromRule,
    draftIssue,
    draftToInput,
    emptyDraft,
    limitState,
    saveGate,
    serverMessage,
    type RuleDraft,
    type TerritoryRuleItem,
    type TerritoryRulesPreview,
} from '../../api/territoryProductRules';

const preview = (over: Partial<TerritoryRulesPreview> = {}): TerritoryRulesPreview => ({
    effectiveProducts: 10,
    pairs: 100,
    productsLimit: 10000,
    pairsLimit: 500000,
    overProductsLimit: false,
    overPairsLimit: false,
    conflictCount: 0,
    conflicts: [],
    ...over,
});
const withBrand = (over: Partial<RuleDraft> = {}): RuleDraft => ({
    ...emptyDraft(),
    manufacturerIds: ['7'],
    ...over,
});

describe('rule form to input mapping', () => {
    it('sends only the filled dimensions and trims the name part', () => {
        const input = draftToInput(
            withBrand({ namePart: '  bolt ', properties: [['1', '2'], []], validTo: '2027-01-31' }),
        );
        expect(input).toEqual({
            exclude: false,
            validTo: '2027-01-31',
            filter: {
                collectionIds: undefined,
                manufacturerIds: ['7'],
                properties: [['1', '2']],
                namePart: 'bolt',
                productIds: undefined,
            },
        });
    });

    it('round-trips a stored rule into a draft and back', () => {
        const rule: TerritoryRuleItem = {
            id: '1',
            exclude: true,
            validFrom: '2026-12-01',
            validTo: null,
            filter: {
                collectionIds: ['3'],
                manufacturerIds: null,
                properties: [['5']],
                characteristics: null,
                namePart: null,
                productIds: null,
            },
        };
        const draft = draftFromRule(rule);
        expect(draft).toMatchObject({ exclude: true, validTo: '', collectionIds: ['3'] });
        expect(draftToInput(draft).filter.properties).toEqual([['5']]);
    });
});

describe('rule issues', () => {
    it('flags a rule without conditions', () => {
        expect(draftIssue(emptyDraft(), '')).toBe('empty');
        expect(draftIssue(withBrand(), '')).toBeNull();
    });

    it('flags a short name part, too many products and an end before the start', () => {
        expect(draftIssue(withBrand({ namePart: 'ab' }), '')).toBe('namePartShort');
        const many = Array.from({ length: MAX_EXPLICIT_PRODUCTS + 1 }, (_, i) => String(i));
        expect(draftIssue(emptyDraft(), '')).not.toBe('tooManyProducts');
        expect(draftIssue({ ...emptyDraft(), productIds: many }, '')).toBe('tooManyProducts');
        expect(draftIssue(withBrand({ validTo: '2026-12-01' }), '2026-12-01')).toBe(
            'periodInvalid',
        );
    });
});

describe('limit state and save gate', () => {
    it('names which limit is exceeded', () => {
        expect(limitState(null)).toBe('ok');
        expect(limitState(preview({ overProductsLimit: true }))).toBe('products');
        expect(limitState(preview({ overPairsLimit: true }))).toBe('pairs');
        expect(limitState(preview({ overProductsLimit: true, overPairsLimit: true }))).toBe('both');
    });

    it('allows saving a clean preview and an emptied rule list', () => {
        expect(saveGate([withBrand()], '', preview(), false)).toEqual({
            allowed: true,
            reason: 'ok',
        });
        expect(saveGate([], '', null, false).allowed).toBe(true);
    });

    it.each([
        ['a limit is exceeded', preview({ overPairsLimit: true }), 'limit'],
        ['there are conflicts', preview({ conflictCount: 2 }), 'conflicts'],
    ] as const)('blocks saving when %s', (_name, p, reason) => {
        expect(saveGate([withBrand()], '', p, false)).toEqual({ allowed: false, reason });
    });

    it('blocks saving while the preview is pending, missing, or a rule is incomplete', () => {
        expect(saveGate([withBrand()], '', preview(), true).reason).toBe('pending');
        expect(saveGate([withBrand()], '', null, false).reason).toBe('pending');
        expect(saveGate([emptyDraft()], '', preview(), false).reason).toBe('issue');
    });

    it('asks for a confirmation before saving an emptied rule list', () => {
        expect(saveGate([], '', null, false, false)).toEqual({ allowed: false, reason: 'confirm' });
        expect(saveGate([], '', null, false, true).allowed).toBe(true);
    });

    it('blocks more rules than the territory may hold', () => {
        const drafts = Array.from({ length: MAX_RULES + 1 }, () => withBrand());
        expect(saveGate(drafts, '', preview(), false).reason).toBe('tooManyRules');
    });
});

describe('server message', () => {
    it('reads an error message and tolerates a non-error', () => {
        expect(serverMessage(new Error('Customer 1 holds 3 products'))).toBe(
            'Customer 1 holds 3 products',
        );
        expect(serverMessage('x')).toBe('');
    });
});
