import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import type { OverdueDocumentFact } from '@mivend/plugin-deferred-payment';

import createSchema from '../fixtures/create-approval.schema.json';
import { bodyOptions, creditFacts } from '../fixtures/credit-facts';
import { buildCreditRequestBody } from '../../credit-request-body';
import type { CreditApprovalBody, CreditFacts } from '../../types';

const validate = addFormats(new Ajv({ allErrors: true, strict: false })).compile(createSchema);
const doc = (n: number, over: Partial<OverdueDocumentFact> = {}): OverdueDocumentFact => ({
    number: `D-${n}`,
    date: '2026-10-01',
    dueDate: '2026-10-15',
    daysOverdue: 12,
    amountKopecks: 10_000,
    ...over,
});
const full: CreditFacts = {
    ...creditFacts,
    overdueDays: 12,
    overdueAmountKopecks: 30_000,
    overdueDocuments: [doc(1), doc(2, { daysOverdue: 5 }), doc(3, { daysOverdue: 3 })],
};
const credit = (over: Partial<CreditFacts>): CreditApprovalBody['credit'] =>
    buildCreditRequestBody({ ...full, ...over }, 1, bodyOptions).credit;

// Work's rules: oldest days, sum, total within debt, dates, unique numbers, 1..100.
function workAccepts(c: CreditApprovalBody['credit']): boolean {
    const docs = c.overdueDocuments;
    if (c.overdueAmount !== undefined && c.overdueAmount > c.currentDebt) return false;
    if (!docs) return true;
    const sum = docs.reduce((t, d) => t + d.amount, 0);
    return (
        docs.length >= 1 &&
        docs.length <= 100 &&
        Math.max(...docs.map(d => d.daysOverdue)) === c.overdueDays &&
        sum <= c.currentDebt &&
        (c.overdueAmount === undefined || Math.abs(sum - c.overdueAmount) <= 0.01) &&
        docs.every(d => d.dueDate >= d.date && d.daysOverdue >= 1 && d.amount > 0) &&
        new Set(docs.map(d => d.number)).size === docs.length
    );
}

describe('overdue detail of the credit body', () => {
    it('the full picture passes every rule of the approvals service and the schema', () => {
        const body = buildCreditRequestBody(full, 1, bodyOptions);
        expect(body.credit.overdueDocuments).toHaveLength(3);
        expect(body.credit.overdueAmount).toBe(300);
        expect(workAccepts(body.credit)).toBe(true);
        expect(validate(body)).toBe(true);
    });

    it.each([
        ['days differ from the oldest document', { overdueDays: 13 }],
        ['a due date before the date', { overdueDocuments: [doc(1, { dueDate: '2026-09-30' })] }],
        ['duplicate numbers', { overdueDocuments: [doc(1), doc(1)] }],
        ['the sum differs from the overdue amount', { overdueAmountKopecks: 30_100 }],
        [
            'more than 100 documents',
            {
                overdueAmountKopecks: 101 * 100,
                overdueDocuments: Array.from({ length: 101 }, (_, i) =>
                    doc(i, { amountKopecks: 100, daysOverdue: i === 0 ? 12 : 1 }),
                ),
            },
        ],
    ])('omits the documents but keeps the amount and the days: %s', (_n, over) => {
        const c = credit(over as Partial<CreditFacts>);
        expect(c).not.toHaveProperty('overdueDocuments');
        expect(c.overdueAmount).toBeGreaterThan(0);
        expect(c.triggers).toContain('overdue');
        expect(workAccepts(c)).toBe(true);
    });

    it('caps the amount at the debt and omits the documents when the overdue sum exceeds it', () => {
        const c = credit({ creditBalanceRubles: 1, openUnconfirmedRubles: 0 });
        expect(c.overdueAmount).toBe(c.currentDebt);
        expect(c).not.toHaveProperty('overdueDocuments');
        expect(c.overdueDays).toBe(12);
        expect(c.triggers).toContain('overdue');
        expect(workAccepts(c)).toBe(true);
    });

    it('always carries overdueAmount, zero when nothing is overdue', () => {
        const c = credit({ overdueDays: 0, overdueAmountKopecks: undefined, overdueDocuments: [] });
        expect(c.overdueAmount).toBe(0);
        expect(
            validate(
                buildCreditRequestBody(
                    {
                        ...full,
                        overdueDays: 0,
                        overdueAmountKopecks: undefined,
                        overdueDocuments: [],
                    },
                    1,
                    bodyOptions,
                ),
            ),
        ).toBe(true);
    });

    it('sends no triggers for a prepayment request and when nothing applies', () => {
        const prepayment = credit({ reason: 'prepayment', creditLimitRubles: 0 });
        expect(prepayment).not.toHaveProperty('triggers');
        const none = credit({
            overdueDays: 0,
            creditBalanceRubles: 0,
            openUnconfirmedRubles: 0,
            overdueAmountKopecks: 0,
            overdueDocuments: undefined,
        });
        expect(none).not.toHaveProperty('triggers');
        expect(none.overdueAmount).toBe(0);
    });
});

describe('overdue days agree with the overdue amount', () => {
    it('a zero debt caps the amount to zero: days 0 and no overdue trigger', () => {
        const c = credit({
            creditBalanceRubles: 0,
            openUnconfirmedRubles: 0,
            creditLimitRubles: 1_000_000,
            overdueDocuments: undefined,
        });
        expect(c.overdueAmount).toBe(0);
        expect(c.overdueDays).toBe(0);
        expect(c.triggers ?? []).not.toContain('overdue');
    });

    it.each([0, 5, 12, 400])('days > 0 never go with amount 0 (days %i)', days => {
        const c = credit({ overdueDays: days, overdueAmountKopecks: undefined });
        expect(c.overdueAmount).toBe(0);
        expect(c.overdueDays).toBe(0);
    });

    it('days > 0 with amount > 0 stay and trigger overdue', () => {
        const c = credit({});
        expect(c.overdueDays).toBe(12);
        expect(c.overdueAmount).toBe(300);
        expect(c.triggers).toContain('overdue');
    });
});
