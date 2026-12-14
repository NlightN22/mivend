// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ credit: vi.fn(), list: vi.fn() }));
vi.mock('../../api/partners', () => ({
    fetchPartnerCredit: api.credit,
    fetchPartnerCounterparties: api.list,
    linkPartnerCounterparty: vi.fn(),
    unlinkPartnerCounterparty: vi.fn(),
    partnerErrorKey: (_e: unknown, fallback: string) => fallback,
}));
vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({ currencyCode: ref('USD') }),
}));

import PartnerFinanceTab from '../../components/partners/PartnerFinanceTab.vue';

describe('partner finance tab', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        setLocale('en');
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

    it('lists the counterparties with real names and marks the money columns as in development', async () => {
        const wrapper = mount(PartnerFinanceTab, {
            props: {
                partnerId: '7',
                partnerUuid: 'p-uuid',
                partnerName: 'Partner 7',
                canReadCommitments: false,
                canReadRebate: false,
                canManageRebate: false,
                canManagePrograms: false,
            },
            global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
        });
        await flushPromises();
        const block = wrapper.get('[data-testid=partner-cp-finance]');
        expect(block.text()).toContain('Counterparty finances (1)');
        expect(block.text()).toContain('Counterparty 1');
        expect(block.text()).toContain('In development');
        expect(wrapper.get('[data-testid=partner-credit-limit]').text()).toContain('50,000');
        expect(wrapper.get('[data-testid=finance-events]').text()).toContain('In development');
    });
});
