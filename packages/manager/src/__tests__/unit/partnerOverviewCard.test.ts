// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { i18n, setLocale } from '../../i18n';
import enCard from '../../i18n/en/partnerCard';
import ruCard from '../../i18n/ru/partnerCard';

const api = vi.hoisted(() => ({ credit: vi.fn() }));
vi.mock('../../api/partners', () => ({ fetchPartnerCredit: api.credit }));
vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({ currencyCode: ref('USD') }),
}));

import PartnerOverviewCredit from '../../components/partners/PartnerOverviewCredit.vue';
import PartnerOverviewPortal from '../../components/partners/PartnerOverviewPortal.vue';
import PartnerOverviewStats from '../../components/partners/PartnerOverviewStats.vue';

const global = { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } };
const link = (tab: string): string => `/?tab=${tab}`;

describe('partner overview cards', () => {
    beforeEach(() => {
        api.credit.mockReset();
        setLocale('en');
    });

    it('shows the credit figures of the partner', async () => {
        api.credit.mockResolvedValue({ amount: '50000.00', termDays: 30 });
        const wrapper = mount(PartnerOverviewCredit, {
            props: { partnerId: '7', financeLink: '/finance' },
            global,
        });
        await flushPromises();
        expect(wrapper.get('[data-testid=overview-credit-limit]').text()).toContain('50,000');
        expect(wrapper.get('[data-testid=overview-credit-term]').text()).toContain('30');
        expect(wrapper.find('[data-testid=overview-credit-prepayment]').exists()).toBe(false);
    });

    it('marks a partner with no credit figures as limit not set, not as zero', async () => {
        api.credit.mockResolvedValue({ amount: null, termDays: null });
        const wrapper = mount(PartnerOverviewCredit, {
            props: { partnerId: '7', financeLink: '/finance' },
            global,
        });
        await flushPromises();
        expect(wrapper.get('[data-testid=overview-credit-prepayment]').text()).toBe(
            'Limit not set',
        );
        expect(wrapper.get('[data-testid=overview-credit-limit]').text()).toBe('Not set');
    });

    it('shows a single figure without any badge', async () => {
        api.credit.mockResolvedValue({ amount: null, termDays: 14 });
        const wrapper = mount(PartnerOverviewCredit, {
            props: { partnerId: '7', financeLink: '/finance' },
            global,
        });
        await flushPromises();
        expect(wrapper.find('[data-testid=overview-credit-prepayment]').exists()).toBe(false);
        expect(wrapper.get('[data-testid=overview-credit-term]').text()).toContain('14');
    });

    it('counts the tiles from real figures and marks the data quality as in development', () => {
        const wrapper = mount(PartnerOverviewStats, {
            props: {
                tabs: ['overview', 'portal'],
                linkFor: link,
                counterparties: 2,
                contracts: 4,
                sites: 3,
                portalUsers: 20,
                portalUsersPartial: true,
            },
            global,
        });
        const text = wrapper.text();
        expect(text).toContain('2');
        expect(text).toContain('3');
        expect(text).toContain('20+');
        expect(wrapper.get('[data-testid=partner-quality]').text()).toContain('In development');
    });

    it('hides the portal tile without the portal tab', () => {
        const wrapper = mount(PartnerOverviewStats, {
            props: {
                tabs: ['overview'],
                linkFor: link,
                counterparties: 1,
                contracts: null,
                sites: null,
                portalUsers: null,
                portalUsersPartial: false,
            },
            global,
        });
        expect(wrapper.text()).not.toContain('Portal users');
    });

    it('says when no portal access is granted', () => {
        const wrapper = mount(PartnerOverviewPortal, {
            props: { users: 0, partial: false, portalLink: '/portal' },
            global,
        });
        expect(wrapper.text()).toContain('No access granted');
    });

    it('has the same card keys in both languages', () => {
        const keys = (o: object, p = ''): string[] =>
            Object.entries(o).flatMap(([k, v]) =>
                typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`],
            );
        expect(keys(ruCard).sort()).toEqual(keys(enCard).sort());
    });
});
