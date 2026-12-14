// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ agreements: vi.fn(), progress: vi.fn(), settlements: vi.fn() }));
vi.mock('../../api/rebate', () => ({
    fetchRebateAgreements: api.agreements,
    fetchRebateProgress: api.progress,
    fetchRebateSettlements: api.settlements,
}));

import PartnerRebate from '../../components/partners/PartnerRebate.vue';

const AGREEMENT = {
    uuid: 'a1',
    number: '4001',
    version: 1,
    status: 'active',
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [
        { threshold: 0, ratePercent: 1 },
        { threshold: 100_000_00, ratePercent: 2 },
        { threshold: 500_000_00, ratePercent: 3 },
    ],
    limitAmount: null,
    goalAmount: null,
    goalCommitmentUuid: null,
    publishedToClient: false,
};

const mountBlock = () =>
    mount(PartnerRebate, {
        props: { partnerUuid: 'p1', partnerId: '7', canManage: false },
        global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    });

describe('partner rebate block', () => {
    beforeEach(() => {
        setLocale('en');
        api.agreements.mockReset();
        api.progress.mockReset();
        api.settlements.mockReset();
    });

    it('shows the rate, the step, what is missing to the next step and the settlements', async () => {
        api.agreements.mockResolvedValue([AGREEMENT]);
        api.progress.mockResolvedValue({
            ratePercent: 2,
            currentStep: 1,
            nextStep: 2,
            nextThreshold: 500_000_00,
            nextRatePercent: 3,
            missingToNext: 200_000_00,
            goalPercent: null,
            factBase: 300_000_00,
            dataDate: '2027-03-01T00:00:00Z',
        });
        api.settlements.mockResolvedValue([
            {
                uuid: 's1',
                number: '9001',
                periodFrom: '2027-01-01',
                periodTo: '2027-03-31',
                factBase: 300_000_00,
                ratePercent: 2,
                amount: 6_000_00,
                status: 'created',
                erpTransferStatus: 'not_sent',
            },
        ]);
        const w = mountBlock();
        await flushPromises();
        expect(w.get('[data-testid=partner-rebate-status]').text()).toBe('Active');
        expect(w.get('[data-testid=partner-rebate-rate]').text()).toContain('Rate now: 2%');
        expect(w.get('[data-testid=partner-rebate-rate]').text()).toContain('step 2 of 3');
        expect(w.text()).toContain('left to reach 3%');
        expect(w.get('[data-testid=partner-rebate-settlements]').text()).toContain('9001');
        expect(w.get('[data-testid=partner-rebate-settlements]').text()).toContain('Not sent');
        expect(api.progress).toHaveBeenCalledWith('a1');
    });

    it('does not read the progress of a draft and says so', async () => {
        api.agreements.mockResolvedValue([{ ...AGREEMENT, status: 'draft' }]);
        api.settlements.mockResolvedValue([]);
        const w = mountBlock();
        await flushPromises();
        expect(api.progress).not.toHaveBeenCalled();
        expect(w.text()).toContain('shown once the agreement is active');
        expect(w.text()).toContain('No settlements yet');
    });

    it('says there is no agreement and reads nothing else', async () => {
        api.agreements.mockResolvedValue([]);
        const w = mountBlock();
        await flushPromises();
        expect(w.find('[data-testid=partner-rebate-empty]').exists()).toBe(true);
        expect(api.settlements).not.toHaveBeenCalled();
    });

    it('shows a retry state, never an empty block, when the read fails', async () => {
        api.agreements.mockRejectedValue(new Error('x'));
        const w = mountBlock();
        await flushPromises();
        expect(w.find('[data-testid=partner-rebate]').exists()).toBe(false);
        expect(w.text()).toContain('could not load');
    });
});
