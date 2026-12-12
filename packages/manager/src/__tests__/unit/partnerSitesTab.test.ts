// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ fetchSites: vi.fn() }));
vi.mock('../../api/siteRegistry', () => ({ fetchSites: api.fetchSites }));

import { fetchPartnerSiteCounts } from '../../api/partnerSiteCounts';
import PartnerSitesSummary from '../../components/partners/PartnerSitesSummary.vue';

const totals: Record<string, number> = {
    all: 10,
    UNCONFIRMED: 4,
    'NO_ADDRESS,NO_LOCATION': 3,
    NO_LOCATION: 2,
};

describe('partner site counters', () => {
    beforeEach(() => {
        api.fetchSites.mockReset();
        setLocale('en');
        api.fetchSites.mockImplementation(
            async (options: { filter: { defects?: { in: string[] } } }) => ({
                items: [],
                totalItems: totals[options.filter.defects?.in.join(',') ?? 'all'],
            }),
        );
    });

    it('counts through the registry filter of the partner without loading rows', async () => {
        const counts = await fetchPartnerSiteCounts('7');
        expect(counts).toEqual({
            total: 10,
            unconfirmed: 4,
            confirmed: 6,
            needCheck: 3,
            withCoordinates: 8,
        });
        expect(api.fetchSites).toHaveBeenCalledTimes(4);
        for (const [options] of api.fetchSites.mock.calls) {
            expect(options.take).toBe(0);
            expect(options.filter.partnerId).toEqual({ in: ['7'] });
        }
    });

    it('shows the counters and marks the map and the site type as in development', () => {
        const wrapper = mount(PartnerSitesSummary, {
            props: {
                counts: {
                    total: 10,
                    confirmed: 6,
                    needCheck: 3,
                    unconfirmed: 4,
                    withCoordinates: 8,
                },
                failed: false,
            },
            global: { plugins: [i18n] },
        });
        expect(wrapper.get('[data-testid=sites-count-total]').text()).toBe('10');
        expect(wrapper.get('[data-testid=sites-count-confirmed]').text()).toBe('6');
        expect(wrapper.get('[data-testid=sites-count-needCheck]').text()).toBe('3');
        expect(wrapper.get('[data-testid=sites-map]').text()).toContain('In development');
        expect(wrapper.get('[data-testid=sites-map]').text()).toContain('8 of 10');
        expect(wrapper.text().match(/In development/g)!.length).toBeGreaterThanOrEqual(3);
        expect(wrapper.get('button').attributes('disabled')).toBeDefined();
    });

    it('shows a dash instead of a number until the counters load', () => {
        const wrapper = mount(PartnerSitesSummary, {
            props: { counts: null, failed: false },
            global: { plugins: [i18n] },
        });
        expect(wrapper.get('[data-testid=sites-count-total]').text()).toBe('—');
    });
});
