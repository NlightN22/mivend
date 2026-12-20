import { describe, expect, it } from 'vitest';
import { cardTotals, growthPending } from '../../utils/partnerRebateCard';
import type { PartnerRebateCard } from '../../api/partnerRebateCard';

const agreement = (growthState: string | null) => ({
    agreement: { status: 'active', currency: 'RUB', limitAmount: null },
    confirmedAmount: 0,
    forecastAmount: 20_000,
    progress: {
        factBase: 1_000_000,
        ratePercent: 2,
        growth: growthState ? { state: growthState } : null,
    },
});

describe('growth figures wait for the base', () => {
    it('marks a growth progress pending until the base is fixed', () => {
        expect(growthPending({ growth: { state: 'unknown' } })).toBe(true);
        expect(growthPending({ growth: { state: 'no-base' } })).toBe(true);
        expect(growthPending({ growth: { state: 'fixed' } })).toBe(false);
        expect(growthPending({ growth: null })).toBe(false);
    });

    it('leaves a pending growth agreement out of the forecast total', () => {
        const card = {
            agreements: [agreement(null), agreement('unknown'), agreement('fixed')],
            programs: [],
        } as unknown as PartnerRebateCard;
        expect(cardTotals(card).forecast).toEqual([{ currency: 'RUB', amount: 40_000 }]);
    });
});
