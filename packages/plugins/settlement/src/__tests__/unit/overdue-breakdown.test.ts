import { describe, expect, it } from 'vitest';

import { buildOverdueBreakdown } from '../../overdue-breakdown';
import type { SettlementBalanceCard } from '../../settlement-shop.types';

const now = new Date('2026-12-28T00:00:00Z');
const card = (over: Partial<SettlementBalanceCard>): SettlementBalanceCard => ({
    organizationId: 'org',
    organizationName: 'Org',
    contractId: '1',
    contractName: 'Main',
    currency: 'RUB',
    openingBalance: 0,
    currentBalance: 0,
    overdue: 0,
    unexplained: 0,
    oldestOverdueDue: null,
    termDays: 14,
    individualTerm: false,
    ...over,
});

describe('overdue breakdown by contract', () => {
    it('lists only contracts with overdue, oldest due date first, with term and days overdue', () => {
        const out = buildOverdueBreakdown(
            [
                card({
                    contractId: '1',
                    overdue: 500,
                    currentBalance: 900,
                    oldestOverdueDue: new Date('2026-12-20T00:00:00Z'),
                }),
                card({ contractId: '2', overdue: 0, currentBalance: 100 }),
                card({
                    contractId: '3',
                    overdue: 300,
                    currentBalance: 300,
                    individualTerm: true,
                    termDays: 30,
                    oldestOverdueDue: new Date('2026-12-01T00:00:00Z'),
                }),
            ],
            now,
        );
        expect(out.contracts.map(c => c.contractId)).toEqual(['3', '1']);
        expect(out.contracts[0]).toMatchObject({
            termDays: 30,
            individualTerm: true,
            daysOverdue: 27,
        });
        expect(out.contracts[1].daysOverdue).toBe(8);
    });

    it('reports an overpayment elsewhere per currency and never offsets it', () => {
        const out = buildOverdueBreakdown(
            [
                card({ contractId: '1', overdue: 500, currentBalance: 500 }),
                card({ contractId: '2', currentBalance: -700 }),
                card({ contractId: '3', currentBalance: -100 }),
                card({ contractId: '4', currentBalance: -40, currency: 'USD' }),
            ],
            now,
        );
        expect(out.contracts[0].overdue).toBe(500);
        expect(out.overpaymentOtherContracts).toEqual([
            { currency: 'RUB', amount: 800 },
            { currency: 'USD', amount: 40 },
        ]);
    });

    it('has no lines for a counterparty without overdue and skips cards of unknown contracts', () => {
        const out = buildOverdueBreakdown(
            [card({ contractId: null, overdue: 50, currentBalance: 50 })],
            now,
        );
        expect(out.contracts).toEqual([]);
        expect(out.overpaymentOtherContracts).toEqual([]);
    });

    it('leaves out a contract that has its own overdue line from the overpayment elsewhere', () => {
        const out = buildOverdueBreakdown(
            [
                card({ contractId: '1', overdue: 500, currentBalance: -200 }),
                card({ contractId: '2', currentBalance: -300 }),
            ],
            now,
        );
        expect(out.overpaymentOtherContracts).toEqual([{ currency: 'RUB', amount: 300 }]);
    });
});
