// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import type { OrderDetail } from '../../api/orderDetail';
import OrderWaitTermsHint from '../../components/order-detail/OrderWaitTermsHint.vue';
import en from '../../i18n/en/orderDetail';
import ru from '../../i18n/ru/orderDetail';

const stubs = {
    MvHelpHint: {
        template: '<div><p>{{ title }}</p><slot /></div>',
        props: ['label', 'title', 'text'],
    },
};

type WaitTerms = NonNullable<OrderDetail['waitTerms']>;

const queued: WaitTerms = {
    autoCancelAt: '2026-12-31T10:00:00.000Z',
    autoCancelReason: 'held-order-expired',
    terms: [
        {
            kind: 'confirmation-wait',
            days: 3,
            endsAt: '2026-12-31T10:00:00.000Z',
            source: 'plugin-default',
            limitDays: null,
            dependsOn: ['placement-date', 'approval'],
        },
        {
            kind: 'reserve',
            days: 14,
            endsAt: '2027-01-14T10:00:00.000Z',
            source: 'branch-prepayment-days',
            limitDays: 14,
            dependsOn: ['route', 'unknown-code'],
        },
    ],
};

const mountHint = (locale: string, waitTerms: WaitTerms): ReturnType<typeof mount> =>
    mount(OrderWaitTermsHint, {
        props: { waitTerms },
        global: {
            plugins: [
                createI18n({
                    legacy: false,
                    locale,
                    messages: { en: { orderDetail: en }, ru: { orderDetail: ru } },
                }),
            ],
            stubs,
        },
    });

describe('order wait terms hint', () => {
    it.each([
        [
            'en',
            'Wait for confirmation',
            'standard term',
            'placement date',
            'Cancelled automatically',
        ],
        [
            'ru',
            'Ожидание подтверждения',
            'стандартный срок',
            'дата оформления',
            'отменён автоматически',
        ],
    ])(
        'lists every term with its source and dependencies (%s)',
        (locale, kind, source, depends, cancel) => {
            const text = mountHint(locale, queued).text();
            expect(text).toContain(kind);
            expect(text).toContain(source);
            expect(text).toContain(depends);
            expect(text).toContain(cancel);
            expect(text).toContain('unknown-code');
        },
    );

    it('says the order is never cancelled automatically when there is no cancel date', () => {
        const wrapper = mountHint('en', { ...queued, autoCancelAt: null, terms: [] });
        expect(wrapper.get('[data-testid="wait-terms-cancel"]').text()).toContain(
            'not cancelled automatically',
        );
        expect(wrapper.find('[data-testid="wait-terms-none"]').exists()).toBe(true);
    });
});
