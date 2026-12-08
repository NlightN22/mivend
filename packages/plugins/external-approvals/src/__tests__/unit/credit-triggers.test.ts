import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

import createSchema from '../fixtures/create-approval.schema.json';
import { bodyOptions, creditFacts, excessFacts } from '../fixtures/credit-facts';
import { buildCreditRequestBody } from '../../credit-request-body';
import { approvalCovers, deriveCreditTriggers } from '../../credit-triggers';
import type { OverdueDocumentFact } from '@mivend/plugin-deferred-payment';
import type { CreditApprovalBody, CreditFacts } from '../../types';

const validate = addFormats(new Ajv({ allErrors: true, strict: false })).compile(createSchema);
const within: CreditFacts = {
    ...excessFacts,
    creditBalanceRubles: 1_000,
    openUnconfirmedRubles: 0,
};
const credit = (over: Partial<CreditFacts>): CreditApprovalBody['credit'] =>
    buildCreditRequestBody({ ...excessFacts, ...over }, 1, bodyOptions).credit;
const doc = (n: number, amountKopecks = 100): OverdueDocumentFact => ({
    number: String(n),
    date: '2026-10-01',
    dueDate: '2026-10-15',
    daysOverdue: 9,
    amountKopecks,
});

describe('deriveCreditTriggers', () => {
    it.each([
        ['excess only', { ...excessFacts, overdueDays: 0 }, ['limit-exceeded']],
        ['overdue only', within, ['overdue']],
        ['both', excessFacts, ['limit-exceeded', 'overdue']],
        ['none', { ...within, overdueDays: 0 }, []],
        ['one day is overdue', { ...within, overdueDays: 1 }, ['overdue']],
    ])('%s', (_n, facts, expected) => {
        expect(deriveCreditTriggers(credit(facts))).toEqual(expected);
    });

    it('is empty for a prepayment request whatever the days', () => {
        const c = credit({ reason: 'prepayment', creditLimitRubles: 0 });
        expect(c.triggers).toBeUndefined();
        expect(deriveCreditTriggers(c)).toEqual([]);
    });

    it('treats debt plus order equal to the limit as within it', () => {
        expect(
            deriveCreditTriggers(
                credit({ ...within, overdueDays: 0, creditBalanceRubles: 87_654.33 }),
            ),
        ).toEqual([]);
    });
});

describe('credit section of the body', () => {
    it('sends triggers, the overdue amount and the documents; the body is contract-valid', () => {
        const body = buildCreditRequestBody(
            {
                ...excessFacts,
                overdueDays: 9,
                overdueAmountKopecks: 300,
                overdueDocuments: [doc(1, 100), doc(2, 200)],
            },
            1,
            bodyOptions,
        );
        expect(body.credit).toMatchObject({
            triggers: ['limit-exceeded', 'overdue'],
            overdueAmount: 3,
            overdueDocuments: [
                { number: '1', amount: 1 },
                { number: '2', amount: 2 },
            ],
        });
        expect(validate(body)).toBe(true);
    });

    it('sends the amount without a list when the list is not given', () => {
        const c = credit({ overdueAmountKopecks: 500 });
        expect(c.overdueAmount).toBe(5);
        expect(c).not.toHaveProperty('overdueDocuments');
    });

    it('sends no overdue documents without overdue', () => {
        const c = credit({ ...within, overdueDays: 0, overdueAmountKopecks: 500 });
        expect(c).not.toHaveProperty('overdueDocuments');
    });

    it('changes the hash when the overdue picture changes', async () => {
        const { bodyHash } = await import('../../canonical-json');
        const a = bodyHash(buildCreditRequestBody(creditFacts, 0, bodyOptions));
        const b = bodyHash(
            buildCreditRequestBody({ ...creditFacts, overdueDays: 13 }, 0, bodyOptions),
        );
        const c = bodyHash(
            buildCreditRequestBody({ ...creditFacts, overdueAmountKopecks: 100 }, 0, bodyOptions),
        );
        expect(new Set([a, b, c]).size).toBe(3);
    });
});

describe('approvalCovers', () => {
    it('covers the same or fewer controls, never a new one', () => {
        const both = credit({});
        const excessOnly = credit({ overdueDays: 0 });
        const overdueOnly = credit(within);
        expect(approvalCovers(both, overdueOnly)).toBe(true);
        expect(approvalCovers(overdueOnly, both)).toBe(false);
        expect(approvalCovers(excessOnly, overdueOnly)).toBe(false);
        expect(approvalCovers(overdueOnly, overdueOnly)).toBe(true);
    });
});
