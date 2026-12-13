import { describe, expect, it } from 'vitest';

import { evaluatePartnerCreditChange } from '../../credit-change/partner-credit-caps';
import type { PartnerCreditState } from '../../credit-change/partner-credit-caps';
import { buildPartnerCreditPlan } from '../../credit-change/partner-credit-plan';

const state = (over: Partial<PartnerCreditState> = {}): PartnerCreditState => ({
    partnerId: 1,
    amountMinor: 500_000,
    termDays: 60,
    poolsMinor: 300_000,
    maxCounterpartyDays: 45,
    ...over,
});
const stored = { amount: '5000.00' as string | null, termDays: 60 as number | null };
const plan = (input: object, s = state(), st = stored) =>
    buildPartnerCreditPlan(s, st, { partnerId: '1', ...input }, 'RUB');

describe('evaluatePartnerCreditChange', () => {
    it('raising a figure never breaks the level below', () => {
        expect(
            evaluatePartnerCreditChange(state({ poolsMinor: 900_000 }), { amountMinor: 600_000 }),
        ).toEqual([]);
        expect(
            evaluatePartnerCreditChange(state({ maxCounterpartyDays: 90 }), { termDays: 70 }),
        ).toEqual([]);
    });

    it('refuses an amount lowered below the sum of the pools, by the shortfall', () => {
        const [v] = evaluatePartnerCreditChange(state(), { amountMinor: 250_000 });
        expect(v).toMatchObject({
            code: 'PARTNER_AMOUNT_BELOW_POOLS',
            figure: 'amount',
            exceededBy: 500,
        });
    });

    it('allows an amount lowered to exactly the pools', () => {
        expect(evaluatePartnerCreditChange(state(), { amountMinor: 300_000 })).toEqual([]);
    });

    it('refuses a term lowered below the largest counterparty term', () => {
        const [v] = evaluatePartnerCreditChange(state(), { termDays: 30 });
        expect(v).toMatchObject({
            code: 'PARTNER_TERM_BELOW_COUNTERPARTY',
            figure: 'days',
            exceededBy: 15,
        });
    });

    it('judges a first figure against the level below', () => {
        const empty = state({ amountMinor: null, termDays: null });
        expect(evaluatePartnerCreditChange(empty, { amountMinor: 100_000 })).toHaveLength(1);
        expect(evaluatePartnerCreditChange(empty, { termDays: 10 })).toHaveLength(1);
        expect(evaluatePartnerCreditChange(empty, { amountMinor: 300_000, termDays: 45 })).toEqual(
            [],
        );
    });

    it('does not judge a figure the request does not touch', () => {
        expect(
            evaluatePartnerCreditChange(state({ poolsMinor: 900_000 }), { termDays: 50 }),
        ).toEqual([]);
    });

    it('a partner term of 180 below counterparty terms blocks only a lowering', () => {
        const clamped = state({ termDays: 180, maxCounterpartyDays: 365 });
        expect(evaluatePartnerCreditChange(clamped, { termDays: 180 })).toEqual([]);
        expect(evaluatePartnerCreditChange(clamped, { termDays: 200 })).toEqual([]);
        expect(evaluatePartnerCreditChange(clamped, { termDays: 120 })).toHaveLength(1);
    });
});

describe('buildPartnerCreditPlan', () => {
    it('keeps the stored figure that is left out', () => {
        const p = plan({ requestedAmount: '6000' });
        expect(p).toMatchObject({
            requestedAmount: '6000.00',
            requestedTermDays: 60,
            currentAmount: '5000.00',
        });
    });

    it('refuses an empty request, a no-op and bad formats', () => {
        expect(() => plan({})).toThrow('amount or a term');
        expect(() => plan({ requestedAmount: '5000.00', requestedTermDays: 60 })).toThrow(
            'changes nothing',
        );
        expect(() => plan({ requestedAmount: '-1' })).toThrow('non-negative');
        expect(() => plan({ requestedAmount: '1.234' })).toThrow('2 decimals');
        expect(() => plan({ requestedTermDays: 1.5 })).toThrow('whole number');
        expect(() => plan({ requestedTermDays: -1 })).toThrow('whole number');
        expect(() => plan({ requestedTermDays: 36_501 })).toThrow('whole number');
    });

    it('a first figure on an empty partner is a change and is judged', () => {
        const p = plan(
            { requestedAmount: '1000.00' },
            state({ amountMinor: null, termDays: null }),
            { amount: null, termDays: null },
        );
        expect(p.currentAmount).toBeNull();
        expect(p.violations).toHaveLength(1);
    });

    it('refuses a first figure of zero: the approvals contract sees no change', () => {
        const empty = state({
            amountMinor: null,
            termDays: null,
            poolsMinor: 0,
            maxCounterpartyDays: 0,
        });
        const none = { amount: null, termDays: null };
        expect(() => plan({ requestedAmount: '0' }, empty, none)).toThrow('changes nothing');
        expect(() => plan({ requestedTermDays: 0 }, empty, none)).toThrow('changes nothing');
        expect(
            plan({ requestedAmount: '0', requestedTermDays: 5 }, empty, none).requestedTermDays,
        ).toBe(5);
    });

    it('accepts zero days and a zero amount', () => {
        expect(
            plan({ requestedTermDays: 0 }, state({ maxCounterpartyDays: 0 })).violations,
        ).toEqual([]);
    });
});
