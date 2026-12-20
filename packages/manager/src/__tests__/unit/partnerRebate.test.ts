// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ card: vi.fn(), check: vi.fn(), join: vi.fn() }));
vi.mock('../../api/partnerRebateCard', () => ({
    fetchPartnerRebateCard: api.card,
    checkPartnerProgram: api.check,
}));
vi.mock('../../api/rebateProgram', () => ({ joinProgram: api.join }));
vi.mock('../../api/rebateOverlap', () => ({ loadPartnerOverlaps: async () => [] }));

import PartnerRebate from '../../components/partners/PartnerRebate.vue';

const SCALE = [
    { threshold: 0, ratePercent: 1 },
    { threshold: 100_000_00, ratePercent: 2 },
    { threshold: 500_000_00, ratePercent: 3 },
];
const AGREEMENT = {
    uuid: 'a1',
    number: '4001',
    status: 'active',
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: SCALE,
    limitAmount: null,
};
const PROGRESS = {
    ratePercent: 2,
    currentStep: 1,
    nextStep: 2,
    nextThreshold: 500_000_00,
    nextRatePercent: 3,
    missingToNext: 200_000_00,
    goalPercent: null,
    factBase: 300_000_00,
    dataDate: '2027-03-01T00:00:00Z',
};
const card = (patch: Record<string, unknown> = {}) => ({
    activeAgreementCount: 1,
    programCount: 0,
    availableProgramCount: 1,
    agreements: [
        {
            agreement: AGREEMENT,
            progress: PROGRESS,
            forecastAmount: 6_000_00,
            confirmedAmount: 6_000_00,
        },
    ],
    programs: [],
    availablePrograms: [
        {
            programUuid: 'g1',
            number: '2001',
            currency: 'RUB',
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            scale: SCALE,
            goalAmount: null,
            rejoin: false,
        },
    ],
    settlements: [
        {
            settlement: {
                uuid: 's1',
                number: '9001',
                agreementUuid: 'a1',
                periodFrom: '2027-01-01',
                periodTo: '2027-03-31',
                ratePercent: 2,
                amount: 6_000_00,
                erpTransferStatus: 'not_sent',
            },
            sourceKind: 'agreement',
            sourceUuid: 'a1',
            sourceNumber: '4001',
            currency: 'RUB',
        },
    ],
    ...patch,
});

const mountBlock = (canManage = false) =>
    mount(PartnerRebate, {
        props: { partnerUuid: 'p1', partnerId: '7', canManage, canManagePrograms: canManage },
        global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    });

describe('partner rebate block', () => {
    afterEach(() => vi.unstubAllGlobals());

    beforeEach(() => {
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe(): void {}
                unobserve(): void {}
                disconnect(): void {}
            },
        );
        setLocale('en');
        api.card.mockReset();
        api.check.mockReset();
        api.join.mockReset();
    });

    it('labels the forecast and the confirmed amounts and shows the distance to the next step', async () => {
        api.card.mockResolvedValue(card());
        const w = mountBlock();
        await flushPromises();
        expect(w.get('[data-testid=partner-rebate-status]').text()).toBe('Active');
        expect(w.get('[data-testid=partner-rebate-rate]').text()).toContain('step 2 of 3');
        expect(w.text()).toContain('left to reach 3%');
        expect(w.get('[data-testid=partner-rebate-forecast]').text()).toContain('Forecast');
        expect(w.get('[data-testid=partner-rebate-confirmed]').text()).toContain('Confirmed');
        expect(w.find('[data-testid=partner-rebate-settlements]').exists()).toBe(false);
        await w.get('[data-testid=partner-rebate-history-toggle]').trigger('click');
        expect(w.get('[data-testid=partner-rebate-settlements]').text()).toContain('9001');
    });

    it('checks an available program, and joins only with the right', async () => {
        api.card.mockResolvedValue(card());
        api.check.mockResolvedValue('not_matched');
        const reader = mountBlock();
        await flushPromises();
        expect(reader.find('[data-testid=partner-rebate-join]').exists()).toBe(false);
        await reader.get('[data-testid=partner-rebate-check]').trigger('click');
        await flushPromises();
        expect(api.check).toHaveBeenCalledWith('g1', 'p1');
        expect(reader.get('[data-testid=partner-rebate-verdict]').text()).toContain('outside');

        api.join.mockResolvedValue({});
        const manager = mountBlock(true);
        await flushPromises();
        api.card.mockClear();
        await manager.get('[data-testid=partner-rebate-join]').trigger('click');
        await flushPromises();
        expect(api.join).toHaveBeenCalledWith('g1', 'p1', { comment: undefined });
        expect(api.card).toHaveBeenCalledTimes(1);
    });

    it('says there is no agreement', async () => {
        api.card.mockResolvedValue(card({ agreements: [], settlements: [] }));
        const w = mountBlock();
        await flushPromises();
        expect(w.find('[data-testid=partner-rebate-empty]').exists()).toBe(true);
    });

    it('shows a retry state, never an empty block, when the read fails', async () => {
        api.card.mockRejectedValue(new Error('x'));
        const w = mountBlock();
        await flushPromises();
        expect(w.find('[data-testid=partner-rebate]').exists()).toBe(false);
        expect(w.text()).toContain('could not load');
    });

    it('shows the forecast the server calculated, not turnover times the reached rate', async () => {
        api.card.mockResolvedValue(
            card({
                agreements: [
                    {
                        agreement: { ...AGREEMENT, scaleMethod: 'progressive' },
                        progress: PROGRESS,
                        forecastAmount: 4_321_00,
                        confirmedAmount: 0,
                    },
                ],
            }),
        );
        const w = mountBlock();
        await flushPromises();
        expect(w.get('[data-testid=partner-rebate-forecast]').text()).toContain('4,321');
        expect(w.text()).not.toContain('6,000.00');
    });
});
