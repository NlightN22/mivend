import { describe, expect, it } from 'vitest';

import { applyLadder, applyRules, benefitTypesOf, isUsable } from '../../document-template-rules';
import type { FieldRule } from '../../document-template-values';

const rule = (field: string, presence: string, over: Partial<FieldRule> = {}): FieldRule => ({
    field,
    presence,
    default: null,
    min: null,
    max: null,
    ...over,
});
const PERCENT = ['extra-discount-percent'];
const apply = (
    rules: FieldRule[],
    input: Parameters<typeof applyRules>[3],
    mode: 'draft' | 'submit' = 'submit',
    mechanics = PERCENT,
): ReturnType<typeof applyRules> => applyRules('special-terms', mechanics, rules, input, mode);
const codes = (result: ReturnType<typeof apply>): string[] =>
    result.issues.map(i => `${i.code}:${i.field}`);

describe('template rules on a document', () => {
    it('refuses a kind of benefit the template does not allow', () => {
        expect(codes(apply([], { benefitType: 'fixed-price' }))).toEqual(['BENEFIT:benefitType']);
    });

    it('asks for required fields only when the document is sent', () => {
        const rules = [rule('commitment', 'required'), rule('discountPercent', 'required')];
        expect(codes(apply(rules, {}))).toEqual([
            'REQUIRED:commitment',
            'REQUIRED:discountPercent',
        ]);
        expect(codes(apply(rules, {}, 'draft'))).toEqual([]);
    });

    it('fills a default and holds the value inside the range', () => {
        const rules = [rule('discountPercent', 'optional', { default: '5', min: 2, max: 10 })];
        expect(apply(rules, { percent: null }).input.percent).toBe(5);
        expect(codes(apply(rules, { percent: 11 }))).toEqual(['RANGE:discountPercent']);
        expect(codes(apply(rules, { percent: 1 }, 'draft'))).toEqual(['RANGE:discountPercent']);
        expect(codes(apply(rules, { percent: 10 }))).toEqual([]);
    });

    it('keeps a locked or hidden value the template decides', () => {
        const locked = [rule('discountPercent', 'locked', { default: '5' })];
        expect(apply(locked, {}).input.percent).toBe(5);
        expect(codes(apply(locked, { percent: 6 }))).toEqual(['LOCKED:discountPercent']);
        const hidden = [rule('commitment', 'hidden')];
        expect(codes(apply(hidden, { contractCommitmentId: '7' }))).toEqual(['HIDDEN:commitment']);
    });

    it('reads the template percent as the size of a markup', () => {
        const rules = [rule('discountPercent', 'optional', { default: '5', min: 2, max: 10 })];
        const run = (percent: number | null) =>
            apply(rules, { benefitType: 'markup', percent }, 'submit', ['markup']);
        expect(run(null).input.percent).toBe(-5);
        expect(codes(run(-10))).toEqual([]);
        expect(codes(run(-11))).toEqual(['RANGE:discountPercent']);
    });

    it('reads money in major units and keeps it in minor units', () => {
        const rules = [rule('fixedPrice', 'required', { min: 10, max: 20 })];
        const price = (fixedPrice: number): string[] =>
            codes(
                apply(rules, { benefitType: 'fixed-price', fixedPrice }, 'submit', ['fixed-price']),
            );
        expect(price(1500)).toEqual([]);
        expect(price(2001)).toEqual(['RANGE:fixedPrice']);
    });

    it('does not offer a template that asks for what the form cannot enter', () => {
        expect(isUsable('special-terms', PERCENT, [rule('limitAmount', 'required')])).toBe(false);
        expect(isUsable('special-terms', PERCENT, [rule('limitAmount', 'optional')])).toBe(true);
        expect(
            isUsable('special-terms', PERCENT, [rule('commitment', 'locked', { default: '1' })]),
        ).toBe(false);
        expect(isUsable('special-terms', ['buy-x-get-y'], [])).toBe(false);
        expect(isUsable('marketing-activity', ['buy-x-get-y'], [])).toBe(true);
        expect(isUsable('special-terms', PERCENT, [rule('discountPercent', 'hidden')])).toBe(false);
    });
});

describe('a required scope', () => {
    const rules = [rule('scope', 'required')];

    it('is asked for only when sent, and met by a named partner, counterparty or saved scope', () => {
        expect(codes(apply(rules, {}))).toEqual(['REQUIRED:scope']);
        expect(codes(apply(rules, {}, 'draft'))).toEqual([]);
        expect(codes(apply(rules, { partnerId: '3' }))).toEqual([]);
        expect(codes(apply(rules, { counterpartyIds: ['7'] }))).toEqual([]);
        expect(codes(applyRules('special-terms', PERCENT, rules, {}, 'submit', true))).toEqual([]);
    });

    it('is not asked for when the template does not require it', () => {
        expect(codes(apply([rule('scope', 'optional')], {}))).toEqual([]);
    });
});

describe('the threshold mechanic of a marketing template', () => {
    const steps = [{ threshold: 100, percent: 5 }];
    const rule = {
        field: 'discountPercent',
        presence: 'optional',
        default: null,
        min: null,
        max: 4,
    };

    it('offers a gift and a bundle only for marketing and only for their mechanics', () => {
        expect(benefitTypesOf('marketing-activity', ['buy-x-get-y'], [])).toEqual(['gift']);
        expect(
            benefitTypesOf('marketing-activity', ['bundle', 'extra-discount-percent'], []),
        ).toEqual(['additional-discount', 'bundle']);
        expect(benefitTypesOf('special-terms', ['buy-x-get-y', 'bundle'], [])).toEqual([]);
    });

    it('does not rule a gift or a bundle out by a hidden percent, nor apply the percent rules to them', () => {
        const field = { default: null, min: null, max: null };
        const hidden = [{ field: 'discountPercent', presence: 'hidden', ...field }];
        expect(benefitTypesOf('marketing-activity', ['buy-x-get-y'], hidden)).toEqual(['gift']);
        const locked = [{ field: 'discountPercent', presence: 'locked', ...field, default: '5' }];
        for (const benefitType of ['gift', 'bundle']) {
            const result = applyRules(
                'marketing-activity',
                ['buy-x-get-y', 'bundle'],
                locked,
                { benefitType, percent: 20 },
                'submit',
            );
            expect(result.issues).toEqual([]);
            expect(result.input.percent).toBe(20);
        }
    });

    it('refuses a gift when the template does not allow the mechanic', () => {
        const result = applyRules(
            'marketing-activity',
            PERCENT,
            [],
            { benefitType: 'gift' },
            'submit',
        );
        expect(result.issues).toEqual([{ code: 'BENEFIT', field: 'benefitType' }]);
    });

    it('offers a ladder only for the volume-threshold mechanic', () => {
        expect(benefitTypesOf('marketing-activity', ['volume-threshold'], [])).toEqual(['ladder']);
        expect(benefitTypesOf('marketing-activity', ['extra-discount-percent'], [])).toEqual([
            'additional-discount',
        ]);
        expect(benefitTypesOf('special-terms', ['volume-threshold'], [])).toEqual([]);
    });

    it('takes the template steps when none are given and refuses changes to locked ones', () => {
        const template = { metric: 'weight', locked: true, steps };
        expect(applyLadder(template, [], {}).input.ladder).toEqual({ metric: 'weight', steps });
        const changed = { ladder: { metric: 'weight', steps: [{ threshold: 1, percent: 50 }] } };
        const result = applyLadder(template, [], changed);
        expect(result.issues).toEqual([{ code: 'LOCKED', field: 'ladder' }]);
        expect(applyLadder({ ...template, locked: false }, [], changed).issues).toEqual([]);
    });

    it('bounds every step by the percent range of the template', () => {
        const result = applyLadder(null, [rule], { ladder: { metric: 'weight', steps } });
        expect(result.issues).toEqual([{ code: 'RANGE', field: 'ladder' }]);
    });
});
