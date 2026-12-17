// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import enTerms from '../../i18n/en/partnerTerms';
import ruTerms from '../../i18n/ru/partnerTerms';
import PartnerTermsHistory from '../../components/partners/PartnerTermsHistory.vue';

const fetchHistory = vi.hoisted(() => vi.fn());
vi.mock('../../api/partnerTerms', () => ({ fetchPartnerTermsHistory: fetchHistory }));
vi.mock('../../components/special-terms/benefit', () => ({
    benefitText: () => '5%',
    benefitTypeLabel: () => 'Discount',
}));

const term = (id: string, status: string) => ({
    id,
    number: id,
    title: `Terms ${id}`,
    status,
    benefitType: 'additional-discount',
    percent: 5,
    validTo: '2026-06-30T00:00:00.000Z',
});

function mountIt(): ReturnType<typeof mount> {
    const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: {
            en: { partners: { terms: enTerms } },
            ru: { partners: { terms: ruTerms } },
        } as never,
    });
    return mount(PartnerTermsHistory, {
        props: { partnerId: '7', partnerName: 'Partner A' },
        global: {
            plugins: [i18n],
            stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
        },
    });
}

describe('partner terms history', () => {
    beforeEach(() => fetchHistory.mockReset());

    it('loads only when opened, lists ended terms with their status and links to the rest', async () => {
        fetchHistory.mockResolvedValue({
            terms: [term('1', 'expired'), term('2', 'rejected')],
            total: 12,
        });
        const wrapper = mountIt();
        expect(fetchHistory).not.toHaveBeenCalled();
        await wrapper.get('[data-testid=partner-terms-history-toggle]').trigger('click');
        await flushPromises();
        expect(fetchHistory).toHaveBeenCalledWith('7');
        expect(wrapper.text()).toContain('Terms 1');
        expect(wrapper.text()).toContain('Expired');
        expect(wrapper.text()).toContain('Rejected');
        expect(wrapper.text()).toContain('extra discount 5%');
        expect(wrapper.get('[data-testid=partner-terms-history-more]').text()).toContain('12');
    });

    it('says so when nothing ended and when the read fails', async () => {
        fetchHistory.mockResolvedValueOnce({ terms: [], total: 0 });
        const wrapper = mountIt();
        await wrapper.get('[data-testid=partner-terms-history-toggle]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-testid=terms-history-empty]').exists()).toBe(true);
        await wrapper.get('[data-testid=partner-terms-history-toggle]').trigger('click');
        fetchHistory.mockRejectedValueOnce(new Error('down'));
        await wrapper.get('[data-testid=partner-terms-history-toggle]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-testid=terms-history-failed]').exists()).toBe(true);
    });

    it('has Russian text for every history key', () => {
        const keys = Object.keys(enTerms).filter(k => k.startsWith('history'));
        for (const k of keys) expect(Object.keys(ruTerms)).toContain(k);
    });
});
