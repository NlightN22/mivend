// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import { approvalCauseLabelKey, approvalKindLabelKey } from '../../api/orderApprovalCauses';
import OrderApprovalCauses from '../../components/order-detail/OrderApprovalCauses.vue';
import enOrderDetail from '../../i18n/en/orderDetail';
import ruOrderDetail from '../../i18n/ru/orderDetail';
import enDashboardParts from '../../i18n/en/dashboardParts';
import ruDashboardParts from '../../i18n/ru/dashboardParts';

function render(locale: 'en' | 'ru', props: { causes: never; error: string }): string {
    const i18n = createI18n({
        legacy: false,
        locale,
        messages: {
            en: { orderDetail: enOrderDetail, dashboardParts: enDashboardParts },
            ru: { orderDetail: ruOrderDetail, dashboardParts: ruDashboardParts },
        } as never,
    });
    return mount(OrderApprovalCauses, { props, global: { plugins: [i18n] } }).text();
}

describe('order approval causes', () => {
    it('maps every known code to a catalogue key and the rest to a generic one', () => {
        expect(approvalCauseLabelKey('overdue')).toBe('orderDetail.approvalCauses.cause.overdue');
        expect(approvalCauseLabelKey('weird')).toBe('orderDetail.approvalCauses.cause.unknown');
        expect(approvalKindLabelKey('credit.limit-exceeded')).toBe(
            'dashboardParts.approvalKind.creditLimitExceeded',
        );
        expect(approvalKindLabelKey('x.y')).toBe('orderDetail.approvalCauses.kindUnknown');
    });

    it('shows each remaining cause translated, never a raw code', () => {
        const causes = [
            { approvalType: 'credit.limit-exceeded', causes: ['limit-exceeded', 'overdue'] },
        ] as never;
        const en = render('en', { causes, error: '' });
        expect(en).toContain('Credit limit exceeded');
        expect(en).toContain('the credit limit is exceeded, there is an overdue debt');
        expect(en).not.toContain('limit-exceeded');
        const ru = render('ru', { causes, error: '' });
        expect(ru).toContain('превышен кредитный лимит');
    });

    it('shows the closed text for an empty list and nothing before the first run', () => {
        expect(render('en', { causes: [] as never, error: '' })).toContain('the cause is removed');
        expect(render('ru', { causes: [] as never, error: '' })).toContain('причина устранена');
        expect(render('en', { causes: null as never, error: '' })).toBe('');
    });
});
