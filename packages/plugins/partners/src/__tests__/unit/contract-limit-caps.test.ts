import { describe, expect, it } from 'vitest';

import {
    counterpartyFigures,
    evaluateLimitChange,
    parseLimitMinor,
    type ContractLimitState,
    type PartnerCaps,
} from '../../limit-change/contract-limit-caps';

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
const second = contract({
    id: 2,
    erpId: 'c2',
    name: 'Second',
    limitMinor: 50_000,
    debtDays: 14,
    isMain: false,
});
const partner = (over: Partial<PartnerCaps> = {}): PartnerCaps => ({
    partnerId: 1,
    amountMinor: null,
    termDays: null,
    otherCounterpartiesMinor: 0,
    ...over,
});

describe('evaluateLimitChange', () => {
    it('keeps a non-credit contract out of the pool, the term and the days cap', () => {
        const equipment = contract({
            id: 3,
            erpId: 'c3',
            limitMinor: 900_000,
            debtDays: 1825,
            isMain: false,
            nonCredit: true,
        });
        const { violations } = evaluateLimitChange(
            [main, equipment],
            [{ contractId: 3, debtDays: 1826 }],
            partner({ amountMinor: 100_000, termDays: 30 }),
        );
        expect(violations).toEqual([]);
        expect(counterpartyFigures([equipment, main])).toEqual({
            poolMinor: 100_000,
            debtDays: 30,
        });
    });

    it('has no violation without partner caps and with days within the main contract', () => {
        const { violations } = evaluateLimitChange(
            [main, second],
            [{ contractId: 2, limitMinor: 900_000, debtDays: 30 }],
            null,
        );
        expect(violations).toEqual([]);
    });

    it('reports the exact amount by which the partner amount is exceeded', () => {
        const { violations } = evaluateLimitChange(
            [main, second],
            [{ contractId: 2, limitMinor: 80_000 }],
            partner({ amountMinor: 200_000, otherCounterpartiesMinor: 50_000 }),
        );
        expect(violations).toMatchObject([
            {
                code: 'PARTNER_AMOUNT_EXCEEDED',
                figure: 'amount',
                cap: null,
                requested: null,
                exceededBy: 300,
            },
        ]);
    });

    it('does not judge a partner amount the request does not touch', () => {
        const { violations } = evaluateLimitChange(
            [main, second],
            [{ contractId: 2, debtDays: 10 }],
            partner({ amountMinor: 1, otherCounterpartiesMinor: 1 }),
        );
        expect(violations).toEqual([]);
    });

    it('ignores flagged and inactive contracts in the pool', () => {
        const flagged = contract({
            id: 3,
            erpId: 'c3',
            isMain: false,
            controlledIndividually: true,
        });
        const { violations } = evaluateLimitChange(
            [main, flagged],
            [{ contractId: 3, limitMinor: 9_000_000 }],
            partner({ amountMinor: 100_000 }),
        );
        expect(violations).toEqual([]);
    });

    it('refuses contract days above the counterparty term and names the days', () => {
        const { violations } = evaluateLimitChange(
            [main, second],
            [{ contractId: 2, debtDays: 45 }],
            null,
        );
        expect(violations).toMatchObject([
            {
                code: 'COUNTERPARTY_DAYS_EXCEEDED',
                figure: 'days',
                cap: 30,
                requested: 45,
                exceededBy: 15,
            },
        ]);
    });

    it('lowering the main contract days is judged against the other contracts', () => {
        const { violations } = evaluateLimitChange(
            [main, second],
            [{ contractId: 1, debtDays: 10 }],
            null,
        );
        expect(violations).toMatchObject([
            { code: 'COUNTERPARTY_DAYS_EXCEEDED', subjectName: 'Second', exceededBy: 4 },
        ]);
    });

    it('raising the main contract days above the partner term is a violation', () => {
        const { violations } = evaluateLimitChange(
            [main, second],
            [{ contractId: 1, debtDays: 60 }],
            partner({ termDays: 45 }),
        );
        expect(violations).toMatchObject([
            { code: 'PARTNER_TERM_EXCEEDED', cap: null, requested: null, exceededBy: 15 },
        ]);
        expect(violations[0].message).toMatch(/partner credit change request/);
    });

    it('treats a missing main contract as term 0', () => {
        const { violations } = evaluateLimitChange(
            [second],
            [{ contractId: 2, debtDays: 5 }],
            null,
        );
        expect(violations).toMatchObject([{ cap: 0, exceededBy: 5 }]);
    });
});

describe('parseLimitMinor', () => {
    it('reads plain decimals and treats anything else as no limit', () => {
        expect(parseLimitMinor('1000.5')).toBe(100_050);
        expect(parseLimitMinor('abc')).toBe(0);
        expect(parseLimitMinor(null)).toBe(0);
    });
});
