import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBonuses } from '../../pages/bonuses/useBonuses';

const shopApi = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ shopApi }));
vi.mock('../../api/generated/graphql', () => ({
    RebateAgreementsForMeDocument: 'agreements',
    RebateProgressForMeDocument: 'progress',
    RebateSettlementsForMeDocument: 'settlements',
}));

const AGREEMENT = { uuid: 'agreement-1', number: '101', scale: [] };

function answer(progress: unknown): void {
    shopApi.mockImplementation(async (doc: string) => {
        if (doc === 'agreements') return { rebateAgreementsForMe: [AGREEMENT] };
        if (doc === 'progress') return { rebateProgressForMe: progress };
        return { rebateSettlementsForMe: [{ uuid: 's1' }] };
    });
}

beforeEach(() => {
    shopApi.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('useBonuses', () => {
    it('keeps unknown progress as null, not as a zero rate', async () => {
        answer(null);
        const { cards, load } = useBonuses();
        await load();
        expect(cards.value).toHaveLength(1);
        expect(cards.value[0].progress).toBeNull();
        expect(cards.value[0].settlements).toEqual([{ uuid: 's1' }]);
    });

    it('passes the turnover, the distance and both amounts through unchanged', async () => {
        const progress = {
            ratePercent: 2,
            factAmount: 420_000,
            goalPercent: 84,
            missingToNext: 80_000,
            amountIfEndedNow: 8_400,
            amountAtGoal: null,
        };
        answer(progress);
        const { cards, load } = useBonuses();
        await load();
        expect(cards.value[0].progress).toEqual(progress);
    });

    it('asks progress and settlements of each agreement by its uuid', async () => {
        answer({ ratePercent: 1 });
        await useBonuses().load();
        expect(shopApi).toHaveBeenCalledWith('progress', { agreementUuid: 'agreement-1' });
        expect(shopApi).toHaveBeenCalledWith('settlements', {
            agreementUuid: 'agreement-1',
            take: 12,
        });
    });

    it('has no cards and no error when the customer has no published agreement', async () => {
        shopApi.mockResolvedValue({ rebateAgreementsForMe: [] });
        const { cards, failed, loading, load } = useBonuses();
        await load();
        expect(cards.value).toEqual([]);
        expect(failed.value).toBe(false);
        expect(loading.value).toBe(false);
    });

    it('fails as a whole instead of showing a partial page', async () => {
        shopApi.mockRejectedValue(new Error('down'));
        const { cards, failed, load } = useBonuses();
        await load();
        expect(failed.value).toBe(true);
        expect(cards.value).toEqual([]);
    });
});
