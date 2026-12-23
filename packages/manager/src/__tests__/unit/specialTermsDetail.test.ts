// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ fetch: vi.fn(), publish: vi.fn() }));
vi.mock('../../api/specialTerms', () => ({
    fetchSpecialTerms: api.fetch,
    publishSpecialTerms: api.publish,
}));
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
    benefitType: 'additional-discount',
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
    publishedToClient: false,
    stoppedAt: null,
    stopReason: null,
    stoppedByName: null,
    ...over,
});

const mountPage = () =>
    mount(SpecialTermsDetailPage, {
        global: {
            plugins: [i18n],
            stubs: {
                RouterLink: { template: '<a><slot /></a>' },
                CommercialTermsShell: { template: '<div><slot /></div>' },
            },
        },
    });

describe('special terms detail', () => {
    beforeEach(() => {
        setLocale('en');
        api.fetch.mockReset();
        api.publish.mockReset();
        setActivePinia(createPinia());
    });

    it('shows the card: title, counterparties, contract, commitment and the approval state', async () => {
        api.fetch.mockResolvedValue({
            entry: entry(),
            customers: [{ id: '11', name: 'Customer 11' }],
            codeNames: new Map(),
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

    it('links the approval card in Work only when the service has answered', async () => {
        const open = async (approvalUrl: string | null) => {
            api.fetch.mockResolvedValue({
                entry: entry({ approvalUrl }),
                customers: [],
                codeNames: new Map(),
            });
            const w = mountPage();
            await flushPromises();
            return w;
        };
        const linked = await open('https://work.example.com/approvals/a1');
        const link = linked.get('[data-testid=special-terms-open-in-work]');
        expect(link.attributes('href')).toBe('https://work.example.com/approvals/a1');
        expect(link.text()).toBe('Open in Work');
        const none = await open(null);
        expect(none.find('[data-testid=special-terms-open-in-work]').exists()).toBe(false);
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
            codeNames: new Map(),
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

    describe('publishing to the customer', () => {
        const allow = (): void => {
            const auth = useAuthStore();
            (auth as unknown as { administrator: unknown }).administrator = {
                user: { roles: [{ permissions: ['RequestDiscountGrantApproval'] }] },
            };
        };
        const settled = {
            entry: entry({ status: 'materialized' }),
            customers: [],
            codeNames: new Map(),
        };

        it('offers the action only with the right and a settled row', async () => {
            api.fetch.mockResolvedValue(settled);
            const without = mountPage();
            await flushPromises();
            expect(without.find('[data-testid=special-terms-publish]').exists()).toBe(false);
            allow();
            api.fetch.mockResolvedValue({ entry: entry(), customers: [], codeNames: new Map() });
            const pending = mountPage();
            await flushPromises();
            expect(pending.find('[data-testid=special-terms-publish]').exists()).toBe(false);
            expect(pending.get('[data-testid=special-terms-published]').text()).toBe(
                'Not shown to the customers',
            );
        });

        it('publishes and then withdraws, showing the flag on the card', async () => {
            allow();
            api.fetch.mockResolvedValue(settled);
            api.publish.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
            const w = mountPage();
            await flushPromises();
            await w.get('[data-testid=special-terms-publish]').trigger('click');
            await flushPromises();
            expect(api.publish).toHaveBeenLastCalledWith('5', true);
            expect(w.get('[data-testid=special-terms-published]').text()).toContain(
                'Shown to the named customers',
            );
            expect(w.get('[data-testid=special-terms-publish]').text()).toContain('Stop showing');
            await w.get('[data-testid=special-terms-publish]').trigger('click');
            await flushPromises();
            expect(api.publish).toHaveBeenLastCalledWith('5', false);
        });

        it('keeps the flag and says so when the server refuses', async () => {
            allow();
            api.fetch.mockResolvedValue(settled);
            api.publish.mockRejectedValue(new Error('no'));
            vi.spyOn(console, 'error').mockImplementation(() => undefined);
            const w = mountPage();
            await flushPromises();
            await w.get('[data-testid=special-terms-publish]').trigger('click');
            await flushPromises();
            expect(w.text()).toContain('Could not change what the customers see');
            expect(w.get('[data-testid=special-terms-published]').text()).toBe(
                'Not shown to the customers',
            );
        });
    });
});
