import { describe, expect, it } from 'vitest';
import type { DocumentTemplate } from '../../api/documentTemplates';
import {
    applyTemplate,
    fieldApplies,
    fieldState,
    replacedByTemplate,
    templateErrors,
} from '../../utils/documentTemplate';
import {
    blankSpecialTermsForm,
    validateSpecialTerms,
} from '../../components/special-terms/specialTermsForm';

type Rule = DocumentTemplate['fieldRules'][number];
const rule = (field: string, presence: string, over: Partial<Rule> = {}): Rule => ({
    field,
    presence,
    default: null,
    min: null,
    max: null,
    ...over,
});
const template = (...fieldRules: Rule[]): DocumentTemplate => ({
    uuid: 'u-1',
    key: 'promo',
    number: '1',
    version: 1,
    name: 'Promo',
    purpose: null,
    benefitTypes: ['additional-discount'],
    ladder: null,
    fieldRules,
});
const KEYS = { discountPercent: 'percent', basis: 'justification' };

describe('a chosen template in the form', () => {
    it('overwrites locked and hidden values and only fills empty optional ones', () => {
        const form = { percent: '9', justification: '' };
        const tpl = template(
            rule('discountPercent', 'locked', { default: '5' }),
            rule('basis', 'optional', { default: 'season' }),
        );
        applyTemplate(tpl, KEYS, form, 'additional-discount');
        expect(form).toEqual({ percent: '5', justification: 'season' });
        expect(fieldState(tpl, 'discountPercent').locked).toBe(true);
    });

    it('keeps the reason visible when the template hides it without a text', () => {
        expect(fieldState(template(rule('basis', 'hidden')), 'basis').hidden).toBe(false);
    });

    it('reports the required and the out of range fields', () => {
        const tpl = template(
            rule('discountPercent', 'required', { max: 10 }),
            rule('basis', 'required'),
        );
        const check = (percent: string, mode: 'draft' | 'submit') =>
            templateErrors(tpl, KEYS, { percent, justification: '' }, 'additional-discount', mode);
        expect(check('11', 'draft')).toEqual({ percent: 'templateRange' });
        expect(check('', 'submit')).toEqual({
            percent: 'templateRequired',
            justification: 'templateRequired',
        });
        expect(templateErrors(tpl, KEYS, { percent: '' }, 'fixed-price', 'draft')).toEqual({});
    });

    it('stops a filing without a template once one is published', () => {
        const errors = validateSpecialTerms(blankSpecialTermsForm(), 'submit', Date.now(), {
            required: true,
            selected: null,
        });
        expect(errors.templateUuid).toBe('required');
    });
});

describe('values a template replaces', () => {
    const locked = template(
        rule('discountPercent', 'locked', { default: '5' }),
        rule('basis', 'hidden', { default: 'Seasonal promotion' }),
        rule('period', 'free'),
    );
    const keys = { discountPercent: 'percent', basis: 'justification', period: 'periodFrom' };

    it('names a fixed field that holds a different typed value', () => {
        const form = { percent: '7', justification: 'Own reason', periodFrom: '2027-01-01' };
        expect(replacedByTemplate(locked, keys, form, 'additional-discount')).toEqual([
            'discountPercent',
            'basis',
        ]);
    });

    it('names nothing for an empty field, the template default itself or a free field', () => {
        expect(
            replacedByTemplate(
                locked,
                keys,
                { percent: '', justification: 'Seasonal promotion', periodFrom: 'x' },
                'additional-discount',
            ),
        ).toEqual([]);
    });

    it('ignores a price field that does not apply to the chosen benefit type', () => {
        expect(replacedByTemplate(locked, keys, { percent: '7' }, 'fixed-price')).toEqual([]);
    });
});

describe('fieldApplies for quantity mechanics', () => {
    it('does not apply the percent or the price to a ladder, a gift or a bundle', () => {
        for (const type of ['ladder', 'gift', 'bundle']) {
            expect(fieldApplies('discountPercent', type)).toBe(false);
            expect(fieldApplies('fixedPrice', type)).toBe(false);
        }
        expect(fieldApplies('discountPercent', 'additional-discount')).toBe(true);
        expect(fieldApplies('basis', 'gift')).toBe(true);
    });
});
