// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ shopApi: vi.fn() }));
vi.mock('../../api/client', () => ({ shopApi: api.shopApi }));
vi.mock('../../pages/account/AccountSidebar.vue', () => ({ default: { template: '<aside />' } }));

import CommercialTermsPage from '../../pages/commercial-terms/CommercialTermsPage.vue';

const term = (over: object = {}): Record<string, unknown> => ({
    uuid: 'u1',
    kind: 'special-terms',
    number: '2000000001',
    title: 'Spring volume',
    status: 'active',
    percent: 7,
    productGroupName: 'Acme',
    validFrom: '2026-12-01T00:00:00Z',
    validTo: '2027-06-30T00:00:00Z',
    ...over,
});
const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
});
const mountPage = (): ReturnType<typeof mount> =>
    mount(CommercialTermsPage, { global: { plugins: [i18n, router] } });

describe('My terms page', () => {
    beforeEach(async () => {
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        );
        await setLocale('en');
        api.shopApi.mockReset();
    });

    it('lists the terms as cards with the title, percent, group and status', async () => {
        api.shopApi.mockResolvedValue({
            myCommercialTerms: {
                items: [
                    term(),
                    term({ uuid: 'u2', title: null, status: 'upcoming', productGroupName: null }),
                ],
                totalItems: 2,
            },
        });
        const w = mountPage();
        await flushPromises();
        const cards = w.findAll('[data-testid=commercial-term]');
        expect(cards).toHaveLength(2);
        expect(cards[0].text()).toContain('Spring volume');
        expect(cards[0].text()).toContain('7% discount');
        expect(cards[0].text()).toContain('Acme');
        expect(cards[0].text()).toContain('Active');
        expect(cards[1].text()).toContain('Terms 200-0000001');
        expect(cards[1].text()).toContain('All products');
        expect(cards[1].text()).toContain('Upcoming');
    });

    it('shows a stopped term as stopped, with the day it ended', async () => {
        api.shopApi.mockResolvedValue({
            myCommercialTerms: {
                items: [term({ status: 'stopped', stoppedAt: '2027-02-03T10:00:00Z' })],
                totalItems: 1,
            },
        });
        const w = mountPage();
        await flushPromises();
        expect(w.text()).toContain('Stopped early');
        expect(w.find('[data-testid=commercial-term-stopped]').exists()).toBe(true);
    });

    it('marks a marketing activity with its kind chip and its own untitled label', async () => {
        api.shopApi.mockResolvedValue({
            myCommercialTerms: {
                items: [term(), term({ uuid: 'u3', kind: 'marketing', title: null })],
                totalItems: 2,
            },
        });
        const w = mountPage();
        await flushPromises();
        const kinds = w.findAll('[data-testid=commercial-term-kind]').map(k => k.text());
        expect(kinds).toEqual(['Special terms', 'Promotion']);
        expect(w.findAll('[data-testid=commercial-term]')[1].text()).toContain(
            'Promotion 200-0000001',
        );
        await setLocale('ru');
        await flushPromises();
        expect(w.findAll('[data-testid=commercial-term-kind]').map(k => k.text())).toEqual([
            'Особые условия',
            'Акция',
        ]);
    });

    it('says so in Russian when there are none, and when the read fails', async () => {
        await setLocale('ru');
        api.shopApi.mockResolvedValue({ myCommercialTerms: { items: [], totalItems: 0 } });
        const empty = mountPage();
        await flushPromises();
        expect(empty.text()).toContain('пока нет особых условий и акций');
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        api.shopApi.mockRejectedValue(new Error('x'));
        const broken = mountPage();
        await flushPromises();
        expect(broken.text()).toContain('Не удалось загрузить');
    });
});
