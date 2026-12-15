import { describe, expect, it } from 'vitest';
import type { DocumentTemplate } from '../../api/documentTemplates';
import { applyTemplate, fieldState, templateErrors } from '../../utils/documentTemplate';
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
