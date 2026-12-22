// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import SpecialTermsSummary from '../../components/special-terms/SpecialTermsSummary.vue';
import { blankSpecialTermsForm } from '../../components/special-terms/specialTermsForm';

async function summary(names?: Map<string, string>, over: Record<string, string> = {}) {
    await setLocale('en');
    return mount(SpecialTermsSummary, {
        props: {
            form: { ...blankSpecialTermsForm(), priceTypeCode: 'price-type-wholesale', ...over },
            facets: [
                { code: 'maker', name: 'Manufacturer', values: [{ code: 'zic', name: 'ZIC' }] },
            ],
            partnerName: 'Partner',
            customerNames: [],
            template: null,
            priceTypeNames: names,
        },
        global: { plugins: [i18n] },
    });
}

describe('special terms summary price type', () => {
    it('shows the price type by name, and by code while the names are unknown', async () => {
        expect((await summary(new Map([['price-type-wholesale', 'Wholesale']]))).text()).toContain(
            'Wholesale',
        );
        expect((await summary()).text()).toContain('price-type-wholesale');
    });

    it('names a facet without a value as not chosen, never as any value', async () => {
        expect((await summary(undefined, { facetCode: 'maker' })).text()).toContain(
            'Manufacturer: Not chosen',
        );
    });
});
