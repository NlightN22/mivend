import { describe, expect, it } from 'vitest';

import { bodyOptions, creditFacts } from '../fixtures/credit-facts';
import { buildCreditRequestBody } from '../../credit-request-body';
import { buildCreditTermBody } from '../../credit-term/credit-term-body';
import { percentOf } from '../../discount-request-body';
import type { CreditApprovalBody } from '../../types';
import { failureDetail } from '../../outcome-plan';

const credit = (over: Partial<typeof creditFacts>): CreditApprovalBody['credit'] =>
    buildCreditRequestBody({ ...creditFacts, ...over }, 1, bodyOptions).credit;

describe('credit body respects the approvals contract bounds', () => {
    it('an overpayment is a zero debt, never negative', () => {
        expect(credit({ creditBalanceRubles: -5, openUnconfirmedRubles: 0 }).currentDebt).toBe(0);
    });

    it('keeps a positive debt, a zero limit and a zero amount', () => {
        expect(credit({ creditBalanceRubles: 10, openUnconfirmedRubles: 2.5 }).currentDebt).toBe(
            12.5,
        );
        expect(credit({ creditLimitRubles: 0 }).limit).toBe(0);
        expect(credit({ orderTotalKopecks: 0 }).orderAmount).toBe(0);
    });

    it('clamps a negative limit and overdue days into 0..36500', () => {
        expect(credit({ creditLimitRubles: -1 }).limit).toBe(0);
        expect(credit({ overdueDays: -3 }).overdueDays).toBe(0);
        expect(credit({ overdueDays: 99_999 }).overdueDays).toBe(36_500);
    });
});

describe('other kinds respect the contract bounds', () => {
    const facts = {
        requestUuid: 'u',
        number: '0000001',
        version: 1,
        counterpartyId: 1,
        counterpartyErpId: 'c',
        counterpartyName: 'n',
        currency: 'RUB',
        currentTermDays: 0,
        requestedExtraDays: 0,
        overdueDays: -1,
        amount: -10,
        justification: 'j',
        initiatorErpId: 'i',
        managerErpId: null,
    };

    it('term extension: no negative overdue or amount, a zero extension stays zero (unsendable)', () => {
        const { creditTermExtension: t } = buildCreditTermBody(facts, bodyOptions);
        expect(t).toMatchObject({ requestedTermDays: 0, overdueDays: 0, amount: 0 });
    });

    it('discount percent never exceeds 100', () => {
        expect(percentOf(100, 0)).toBe(100);
        expect(percentOf(100, -50)).toBe(100);
        expect(percentOf(100, 90)).toBe(10);
    });
});

describe('failureDetail', () => {
    it('keeps the approvals service message of a rejected body', () => {
        expect(failureDetail(400, 'HTTP 400 Invalid request content')).toBe(
            'HTTP 400 Invalid request content',
        );
    });
});
