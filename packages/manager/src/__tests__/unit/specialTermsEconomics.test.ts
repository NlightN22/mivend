// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/specialTermsEconomics', () => ({ fetchSpecialTermsEconomics: api.fetch }));

import SpecialTermsEconomics from '../../components/special-terms/SpecialTermsEconomics.vue';

const subject = {
    counterpartyIds: ['11'],
    percent: '5',
    validFrom: '2030-01-01',
    validTo: '2030-01-31',
    facetCode: null,
    facetValueCode: null,
};

async function open(companyWide = false, permissions = ['ReadAnalytics']): Promise<VueWrapper> {
    (useAuthStore() as unknown as { administrator: unknown }).administrator = {
        user: { roles: [{ permissions }] },
    };
    const wrapper = mount(SpecialTermsEconomics, {
        props: { subject, companyWide },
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
});
