// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/specialTerms', () => ({ fetchSpecialTerms: api.fetch }));
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '5' } }) }));

import SpecialTermsDetailPage from '../../pages/special-terms/SpecialTermsDetailPage.vue';

const entry = (over: object = {}) => ({
    id: '5',
    uuid: 'u',
    number: '1000000042',
    createdAt: '2026-12-01T10:00:00Z',
    ruleErpId: null,
    discountRuleId: null,
    status: 'pending',
    priceTypeCode: 'price-type-wholesale',
    facetCode: 'brand',
    facetValueCode: 'acme',
    percent: 7,
    validFrom: '2027-01-01T00:00:00Z',
    validTo: '2027-12-31T00:00:00Z',
    justification: 'Volume held steady',
    counterpartyIds: ['11'],
    title: 'Spring volume',
    contractCommitmentId: 7,
    contractNumber: '2000000005',
    commitmentNumber: '1000000001',
    commitmentExceptionReason: null,
    allowsBelowFloor: false,
    ...over,
});

const mountPage = () =>
    mount(SpecialTermsDetailPage, {
        global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });

describe('special terms detail', () => {
    beforeEach(() => {
        setLocale('en');
        api.fetch.mockReset();
    });

    it('shows the card: title, counterparties, contract, commitment and the approval state', async () => {
        api.fetch.mockResolvedValue({
            entry: entry(),
            customers: [{ id: '11', name: 'Customer 11' }],
        });
        const w = mountPage();
        await flushPromises();
        expect(w.get('[data-testid=special-terms-title]').text()).toBe('Spring volume');
        expect(w.get('[data-testid=special-terms-customers]').text()).toBe('Customer 11');
        expect(w.get('[data-testid=special-terms-commitment]').text()).toContain('100-0000001');
        expect(w.text()).toContain('2000000005');
        expect(w.get('[data-testid=special-terms-approval]').text()).toContain(
            'Waiting for the approvals service',
        );
    });

    it('says so when there is no commitment and shows the reason given instead', async () => {
        api.fetch.mockResolvedValue({
            entry: entry({
                title: null,
                contractCommitmentId: null,
                contractNumber: null,
                commitmentNumber: null,
                commitmentExceptionReason: 'Framework not signed yet',
                allowsBelowFloor: true,
                status: 'materialized',
            }),
            customers: [],
        });
        const w = mountPage();
        await flushPromises();
        expect(w.get('[data-testid=special-terms-title]').text()).toContain('100-0000042');
        expect(w.get('[data-testid=special-terms-commitment]').text()).toBe(
            'Not tied to a commitment',
        );
        expect(w.text()).toContain('Framework not signed yet');
        expect(w.get('[data-testid=special-terms-customers]').text()).toBe('All counterparties');
        expect(w.text()).toContain('positions under the floor need their own approvals');
        expect(w.get('[data-testid=special-terms-approval]').text()).toContain(
            'Approved, the discount applies',
        );
    });

    it('says the card is not found or not visible, and offers a retry when the read fails', async () => {
        api.fetch.mockResolvedValue(null);
        const missing = mountPage();
        await flushPromises();
        expect(missing.find('[data-testid=special-terms-not-found]').exists()).toBe(true);
        api.fetch.mockRejectedValue(new Error('x'));
        const broken = mountPage();
        await flushPromises();
        expect(broken.text()).toContain('could not load');
    });
});
