// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const shopApi = vi.fn();
vi.mock('../../api/client', () => ({ shopApi: (...a: unknown[]) => shopApi(...a) }));

import { i18n, setLocale } from '../../i18n';
import LinePriceExplanation from '../../pages/orders/LinePriceExplanation.vue';

const explanation = {
    sourceKind: 'volume',
    sourceNumber: null,
    sourceTitle: null,
    percent: 3,
    referencePrice: 1000,
    price: 970,
};

const mounted: Array<{ unmount: () => void }> = [];

async function open(locale: 'en' | 'ru'): Promise<void> {
    await setLocale(locale);
    const wrapper = mount(LinePriceExplanation, {
        props: { variantId: '55' },
        global: { plugins: [i18n] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await wrapper.find('[data-testid="why-price"]').trigger('click');
    await flushPromises();
    await flushPromises();
}

beforeEach(() => {
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
    })) as never;
    shopApi.mockReset();
    shopApi.mockResolvedValue({ priceExplanationForVariant: explanation });
});
afterEach(async () => {
    mounted.splice(0).forEach(w => w.unmount());
    await flushPromises();
    document.body.innerHTML = '';
    await setLocale('en');
});

describe('LinePriceExplanation for a cart variant', () => {
    it('asks by variant id and words the answer in English', async () => {
        await open('en');
        expect(shopApi).toHaveBeenCalledTimes(1);
        expect(shopApi.mock.calls[0][1]).toEqual({ variantId: '55' });
        expect(document.body.textContent).toContain('Why this price?');
        expect(document.body.textContent).toContain('A volume discount of 3% applies.');
    });

    it('words the answer in Russian', async () => {
        await open('ru');
        expect(document.body.textContent).toContain('Почему такая цена?');
        expect(document.body.textContent).not.toContain('A volume discount');
    });

    it('says so when the caller has no price for the variant', async () => {
        shopApi.mockResolvedValue({ priceExplanationForVariant: null });
        await open('en');
        expect(document.body.textContent).toContain('There is no price explanation for this line.');
    });
});
