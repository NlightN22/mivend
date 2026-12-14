import { describe, expect, it } from 'vitest';

import type { ContractLimitState, PartnerCaps } from '../../limit-change/contract-limit-caps';
import { upperLevelNeed } from '../../limit-change/contract-limit-upper-levels';

const contract = (over: Partial<ContractLimitState>): ContractLimitState => ({
    id: 1,
    erpId: 'c1',
    name: 'Main',
    isActive: true,
    controlledIndividually: false,
    limitMinor: 100_000,
    debtDays: 30,
    isMain: true,
    ...over,
});
const main = contract({});
const second = contract({ id: 2, erpId: 'c2', limitMinor: 50_000, debtDays: 14, isMain: false });
const partner: PartnerCaps = {
    partnerId: 1,
    amountMinor: 200_000,
    termDays: 45,
    otherCounterpartiesMinor: 0,
};

describe('upperLevelNeed', () => {
    it('needs nothing above a change that fits', () => {
        expect(upperLevelNeed([main, second], [{ contractId: 2, debtDays: 20 }], partner)).toEqual({
            main: null,
            daysBlock: null,
            partner: null,
        });
    });

    it('judges the partner figures with the main contract already raised to the contract days', () => {
        const need = upperLevelNeed(
            [main, second],
            [{ contractId: 2, limitMinor: 140_000, debtDays: 70 }],
            partner,
        );
        expect(need).toEqual({
            main: { contractId: 1, requiredDebtDays: 70 },
            daysBlock: null,
            partner: { amountMinor: 240_000, termDays: 70 },
        });
    });

    it('asks only for the amount when the days fit', () => {
        const need = upperLevelNeed(
            [main, second],
            [{ contractId: 2, limitMinor: 140_000 }],
            partner,
        );
        expect(need.partner).toEqual({ amountMinor: 240_000, termDays: null });
        expect(need.main).toBeNull();
    });

    it.each([
        ['there is none', [contract({ isMain: false }), second]],
        ['it awaits the ERP', [contract({ erpId: null }), second]],
        ['it is terminated', [contract({ isActive: false }), second]],
    ])('cannot raise a main contract when %s', (_label, contracts) => {
        const need = upperLevelNeed(contracts, [{ contractId: 2, debtDays: 70 }], null);
        expect(need).toMatchObject({ main: null, daysBlock: 'NO_MAIN_CONTRACT' });
    });

    it('does not undo a request that lowers the main contract', () => {
        const need = upperLevelNeed([main, second], [{ contractId: 1, debtDays: 7 }], null);
        expect(need).toMatchObject({ main: null, daysBlock: 'MAIN_LOWERED' });
    });
});
