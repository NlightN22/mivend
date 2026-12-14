// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ fetch: vi.fn(), payback: vi.fn(), partner: vi.fn() }));
vi.mock('../../api/specialTermsPayback', () => ({ fetchSpecialTermsPayback: api.payback }));
vi.mock('../../api/partners', () => ({ fetchPartner: api.partner }));
vi.mock('vue-router', () => ({
    useRouter: () => ({ resolve: (to: string) => ({ href: to }) }),
}));
vi.mock('../../api/specialTermsEconomics', () => ({ fetchSpecialTermsEconomics: api.fetch }));

import SpecialTermsEconomics from '../../components/special-terms/SpecialTermsEconomics.vue';
import SpecialTermsRebateOffer from '../../components/special-terms/SpecialTermsRebateOffer.vue';

const subject = {
    counterpartyIds: ['11'],
    percent: '5',
    validFrom: '2030-01-01',
    validTo: '2030-01-31',
    facetCode: null,
    facetValueCode: null,
};

function signIn(permissions: string[]): void {
    (useAuthStore() as unknown as { administrator: unknown }).administrator = {
        user: { roles: [{ permissions }] },
    };
}

async function open(
    companyWide = false,
    permissions = ['ReadAnalytics'],
    commitment: string | null = null,
): Promise<VueWrapper> {
    signIn(permissions);
    const wrapper = mount(SpecialTermsEconomics, {
        props: { subject: { ...subject, contractCommitmentId: commitment }, companyWide },
        global: { plugins: [i18n] },
    });
    await vi.runAllTimersAsync();
    await flushPromises();
    return wrapper;
}

describe('special terms economics', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        setLocale('en');
        setActivePinia(createPinia());
        vi.clearAllMocks();
    });

    it('says unavailable, never zero, when there is no trustworthy figure', async () => {
        api.fetch.mockResolvedValue({ available: false, lines: [] });

        const wrapper = await open();

        expect(wrapper.text()).toContain('Turnover is unavailable.');
        expect(wrapper.find('dl').exists()).toBe(false);
    });

    it('says unavailable when the request fails', async () => {
        api.fetch.mockRejectedValue(new Error('down'));

        expect((await open()).text()).toContain('Turnover is unavailable.');
    });

    it('asks nothing for company-wide terms or without the analytics right', async () => {
        expect((await open(true)).text()).toContain('company-wide');
        expect((await open(false, [])).text()).toContain('right to read analytics');
        expect(api.fetch).not.toHaveBeenCalled();
    });

    const margin = ['ReadAnalytics', 'ReadConfidentialPriceTypes'];
    const payback = {
        state: 'ok',
        growthPercent: '11.2',
        periodFrom: '2029-12-01',
        periodTo: '2029-12-31',
        allProducts: true,
        linesTotal: 10,
        linesWithCost: 8,
        linesEstimated: 0,
    };

    it('shows the payback growth and its coverage only for terms with a commitment', async () => {
        api.fetch.mockResolvedValue({ available: false, lines: [] });
        api.payback.mockResolvedValue(payback);

        expect((await open(false, margin)).text()).not.toContain('pays the concession back');
        expect(api.payback).not.toHaveBeenCalled();
        const text = (await open(false, margin, '3')).text();
        expect(text).toContain('grow by 11.2%');
        expect(text).toContain('8 of 10');
    });

    it('asks no margin without the confidential price right and says when it is unavailable', async () => {
        api.fetch.mockResolvedValue({ available: false, lines: [] });

        expect((await open(false, ['ReadAnalytics'], '3')).text()).toContain('confidential prices');
        expect(api.payback).not.toHaveBeenCalled();
        api.payback.mockResolvedValue({ ...payback, state: 'unavailable', growthPercent: null });
        const text = (await open(false, margin, '3')).text();
        expect(text).toContain('The margin is unavailable');
        expect(text).not.toContain('grow by');
    });

    it('shows no payback for a markup', async () => {
        signIn(margin);
        mount(SpecialTermsEconomics, {
            props: {
                subject: { ...subject, percent: '-5', contractCommitmentId: '7' },
                companyWide: false,
                markup: true,
            },
            global: { plugins: [i18n] },
        });
        await vi.runAllTimersAsync();
        await flushPromises();

        expect(api.fetch).toHaveBeenCalled();
        expect(api.payback).not.toHaveBeenCalled();
    });

    it('offers a retro bonus with the partner prefilled to those who may make agreements', async () => {
        api.partner.mockResolvedValue({ id: '7', uuid: 'p1' });
        const opened = vi.spyOn(window, 'open').mockReturnValue(null);
        const offer = async (permissions: string[]) => {
            signIn(permissions);
            const wrapper = mount(SpecialTermsRebateOffer, {
                props: { partnerId: '7' },
                global: { plugins: [i18n] },
            });
            await flushPromises();
            return wrapper;
        };

        expect((await offer([])).find('button').exists()).toBe(false);
        await (await offer(['ManageRebateAgreement'])).find('button').trigger('click');
        expect(opened).toHaveBeenCalledWith(
            '/commercial-terms/rebate-agreements/new?partner=p1&partnerId=7',
            '_blank',
            'noopener',
        );
    });
});
