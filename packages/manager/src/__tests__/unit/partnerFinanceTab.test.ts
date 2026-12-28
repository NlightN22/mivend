// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({
    credit: vi.fn(),
    list: vi.fn(),
    finance: vi.fn(),
    permissions: new Set<string>(['ReadCounterpartyCredit']),
}));
vi.mock('../../api/partners', () => ({
    fetchPartnerCredit: api.credit,
    fetchPartnerCounterparties: api.list,
    linkPartnerCounterparty: vi.fn(),
    unlinkPartnerCounterparty: vi.fn(),
    partnerErrorKey: (_e: unknown, fallback: string) => fallback,
}));
vi.mock('../../api/partnerFinance', () => ({ fetchPartnerFinance: api.finance }));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (name: string) => api.permissions.has(name) }),
}));
vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({ currencyCode: ref('USD') }),
}));

import PartnerFinanceTab from '../../components/partners/PartnerFinanceTab.vue';

const long = new Date(Date.now() - 10 * 86_400_000).toISOString();
const view = {
    partnerId: '7',
    limitCurrency: 'USD',
    hasCredit: true,
    creditLimitMinor: 50000,
    usedMinor: 15000,
    availableMinor: 35000,
    counterpartiesVisible: 2,
    counterpartiesWithoutData: 1,
    dataAsOf: long,
    exchangeAsOf: long,
    currencies: [
        {
            currency: 'EUR',
            balanceMinor: 2000,
            debtMinor: 2000,
            overdueMinor: 0,
            notDueMinor: 2000,
            overdue1to30Minor: 0,
            overdue31to60Minor: 0,
            overdueOver60Minor: 0,
        },
        {
            currency: 'USD',
            balanceMinor: 15000,
            debtMinor: 15000,
            overdueMinor: 5000,
            notDueMinor: 10000,
            overdue1to30Minor: 5000,
            overdue31to60Minor: 0,
            overdueOver60Minor: 0,
        },
    ],
    counterparties: [
        {
            counterpartyId: '1',
            name: 'Counterparty 1',
            inn: '7701234567',
            isActive: true,
            hasData: true,
            dataAsOf: long,
            limitMinor: 20000,
            usedMinor: 15000,
            figures: [
                { currency: 'USD', balanceMinor: 15000, debtMinor: 15000, overdueMinor: 5000 },
                { currency: 'EUR', balanceMinor: 2000, debtMinor: 2000, overdueMinor: 0 },
            ],
        },
        {
            counterpartyId: '2',
            name: 'Counterparty 2',
            inn: null,
            isActive: true,
            hasData: false,
            dataAsOf: null,
            limitMinor: null,
            usedMinor: null,
            figures: [],
        },
    ],
};

describe('partner finance tab', () => {
    beforeEach(() => {
        api.permissions = new Set(['ReadCounterpartyCredit']);
        setLocale('en');
        api.finance.mockReset();
        api.finance.mockResolvedValue(view);
        api.credit.mockResolvedValue({ amount: '50000.00', termDays: 30 });
        api.list.mockResolvedValue({
            items: [
                {
                    counterpartyId: '1',
                    erpId: 'e1',
                    name: 'Counterparty 1',
                    inn: '7701234567',
                    kpp: null,
                    isActive: true,
                    validFrom: '2026-01-01',
                },
            ],
            totalItems: 1,
        });
    });

    const mountTab = (limitedView = false) =>
        mount(PartnerFinanceTab, {
            props: {
                partnerId: '7',
                partnerUuid: 'p-uuid',
                partnerName: 'Partner 7',
                canReadCommitments: false,
                canReadRebate: false,
                canManageRebate: false,
                canManagePrograms: false,
                limitedView,
            },
            global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
        });

    it('shows the receivables, the per-counterparty figures from one batched read and keeps the placeholders that remain', async () => {
        const wrapper = mountTab();
        await flushPromises();
        expect(api.finance).toHaveBeenCalledTimes(1);
        const block = wrapper.get('[data-testid=partner-cp-finance]');
        expect(block.text()).toContain('Counterparty finances (2)');
        expect(block.text()).toContain('Counterparty 1');
        expect(block.text()).toContain('$150.00');
        expect(block.text()).toContain('No ledger data for this counterparty.');
        expect(block.text()).toContain('Also in EUR');
        expect(wrapper.get('[data-testid=receivables-used]').text()).toContain('$150.00');
        expect(wrapper.get('[data-testid=receivables-available]').text()).toContain('$350.00');
        expect(wrapper.find('[data-testid=usage-bar]').exists()).toBe(true);
        expect(wrapper.get('[data-testid=receivables-partial]').text()).toContain('1 of 2');
        expect(wrapper.find('[data-testid=receivables-stale]').exists()).toBe(true);
        expect(wrapper.get('[data-testid=receivables-EUR]').text()).toContain('€20.00');
        expect(wrapper.get('[data-testid=partner-credit-limit]').text()).toContain('50,000');
        expect(wrapper.get('[data-testid=finance-events]').text()).toContain('In development');
    });

    it('a quiet counterparty is plain information while the exchange is live', async () => {
        api.finance.mockResolvedValue({ ...view, exchangeAsOf: new Date().toISOString() });
        const wrapper = mountTab();
        await flushPromises();
        expect(wrapper.get('[data-testid=receivables-asof]').text()).toContain(
            'Last change in accounting',
        );
        expect(wrapper.find('[data-testid=receivables-stale]').exists()).toBe(false);
    });

    it('warns only when the exchange itself is old', async () => {
        api.finance.mockResolvedValue({ ...view, exchangeAsOf: null });
        const wrapper = mountTab();
        await flushPromises();
        expect(wrapper.find('[data-testid=receivables-stale]').exists()).toBe(false);
    });

    it('the overdue figure is plain text without the credit right', async () => {
        api.permissions.delete('ReadCounterpartyCredit');
        try {
            api.finance.mockResolvedValue(view);
            const wrapper = mountTab();
            await flushPromises();
            expect(wrapper.find('[data-testid=overdue-figure]').exists()).toBe(false);
        } finally {
            api.permissions.add('ReadCounterpartyCredit');
        }
    });

    it('shows a prepayment partner without a usage bar', async () => {
        api.finance.mockResolvedValue({
            ...view,
            hasCredit: false,
            creditLimitMinor: null,
            availableMinor: null,
        });
        const wrapper = mountTab();
        await flushPromises();
        expect(wrapper.get('[data-testid=prepayment]').text()).toBe('No credit (prepayment)');
        expect(wrapper.find('[data-testid=usage-bar]').exists()).toBe(false);
        expect(wrapper.find('[data-testid=receivables-available]').exists()).toBe(false);
    });

    it('shows unknown, never a sum, when no counterparty has ledger data', async () => {
        api.finance.mockResolvedValue({
            ...view,
            usedMinor: null,
            availableMinor: null,
            currencies: [],
        });
        const wrapper = mountTab();
        await flushPromises();
        expect(wrapper.get('[data-testid=receivables-used]').text()).toContain('Unknown');
        expect(wrapper.find('[data-testid=usage-bar]').exists()).toBe(false);
    });

    it('does not read the finance and explains why without the credit right', async () => {
        api.permissions = new Set();
        const wrapper = mountTab();
        await flushPromises();
        expect(api.finance).not.toHaveBeenCalled();
        expect(wrapper.find('[data-testid=partner-cp-finance]').exists()).toBe(false);
        expect(wrapper.text()).toContain('needs the right to see credit data');
    });

    it('offers a retry when the finance cannot load', async () => {
        api.finance.mockRejectedValue(new Error('boom'));
        const wrapper = mountTab();
        await flushPromises();
        expect(wrapper.get('[data-testid=partner-receivables]').text()).toContain(
            'Could not load the partner finance',
        );
        expect(wrapper.get('[data-testid=partner-cp-finance]').text()).toContain(
            'Could not load the counterparty finances.',
        );
    });

    it('hides the partner-wide receivables in the limited view but keeps the visible counterparties', async () => {
        const wrapper = mountTab(true);
        await flushPromises();
        expect(wrapper.find('[data-testid=partner-receivables]').exists()).toBe(false);
        expect(wrapper.find('[data-testid=partner-cp-finance]').exists()).toBe(true);
    });
});
