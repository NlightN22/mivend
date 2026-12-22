// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import SpecialTermsFormBenefit from '../../components/special-terms/SpecialTermsFormBenefit.vue';
import { blankSpecialTermsForm } from '../../components/special-terms/specialTermsForm';

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

async function benefit(over: Record<string, string>, locale: 'en' | 'ru' = 'en') {
    await setLocale(locale);
    return mount(SpecialTermsFormBenefit, {
        props: {
            form: { ...blankSpecialTermsForm(), ...over },
            errors: {},
            priceTypes: ['wholesale'],
            priceTypeNames: new Map([['wholesale', 'Wholesale']]),
            contractPriceType: null,
            facets: [
                { code: 'maker', name: 'Manufacturer', values: [{ code: 'zic', name: 'ZIC' }] },
            ],
            template: null,
        },
        global: { plugins: [i18n] },
    });
}

const coverage = (w: Awaited<ReturnType<typeof benefit>>): string =>
    w.get('[data-testid=special-terms-coverage]').text();

describe('special terms coverage line', () => {
    it('says what the terms cover, in both languages', async () => {
        expect(coverage(await benefit({}))).toBe('The terms cover all products.');
        expect(coverage(await benefit({ facetCode: 'maker' }))).toBe(
            'Choose a value of Manufacturer: without one the terms cover no product.',
        );
        expect(coverage(await benefit({ facetCode: 'maker', facetValueCode: 'zic' }))).toBe(
            'The terms cover products by Manufacturer: ZIC.',
        );
        expect(coverage(await benefit({ facetCode: 'maker', facetValueCode: 'zic' }, 'ru'))).toBe(
            'Условия действуют на товары с признаком «Manufacturer»: ZIC.',
        );
        expect(coverage(await benefit({}, 'ru'))).toBe('Условия действуют на все товары.');
    });
});
