// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import OrderConfirmForm from '../../components/order-detail/OrderConfirmForm.vue';
import { i18n, setLocale } from '../../i18n';

const confirm = (
    ceiling: { terms: 'prepayment' | 'deferred'; days: number } | null,
): ReturnType<ReturnType<typeof mount>['find']> =>
    mount(OrderConfirmForm, {
        props: { days: '3', submitting: false, ceiling },
        global: { plugins: [i18n] },
    }).find('[data-testid="confirm-ceiling-hint"]');

describe('confirm form ceiling hint', () => {
    afterEach(() => setLocale('en'));

    it('shows the ceiling and the payment terms it comes from', () => {
        const hint = confirm({ terms: 'deferred', days: 14 });
        expect(hint.exists()).toBe(true);
        expect(hint.text()).toContain('14');
    });

    it.each(['en', 'ru'] as const)('names the terms in %s', async locale => {
        await setLocale(locale);
        const text = confirm({ terms: 'prepayment', days: 180 }).text();
        expect(text).toContain('180');
        expect(text).toContain(locale === 'en' ? 'prepayment' : 'предоплата');
    });

    it('stays hidden until the ceiling is known', () => {
        expect(confirm(null).exists()).toBe(false);
    });
});
