import { describe, expect, it } from 'vitest';

import {
    aggregatePartnerFinance,
    debtOf,
    type FinanceCounterpartyRef,
} from '../../partner-finance-rules';

const ref = (id: string, limit: number | null = null): FinanceCounterpartyRef => ({
    counterpartyId: id,
    name: `C${id}`,
    inn: null,
    isActive: true,
    creditLimit: limit,
});
const at = new Date('2026-12-10T00:00:00Z');
const base = { partnerId: '1', limitCurrency: 'RUB', aging: [], partnerLimit: '1000.00' };

describe('aggregatePartnerFinance', () => {
    it('sums debt per counterparty so one overpayment never offsets another debt', () => {
        const out = aggregatePartnerFinance({
            ...base,
            counterparties: [ref('1'), ref('2')],
            ledger: [
                {
                    counterpartyId: '1',
                    dataAt: at,
                    figures: [{ currency: 'RUB', balanceMinor: 30000, overdueMinor: 10000 }],
                },
                {
                    counterpartyId: '2',
                    dataAt: at,
                    figures: [{ currency: 'RUB', balanceMinor: -5000, overdueMinor: 0 }],
                },
            ],
        });
        expect(out.usedMinor).toBe(30000);
        expect(out.availableMinor).toBe(100000 - 30000);
        expect(out.currencies[0]).toMatchObject({
            balanceMinor: 25000,
            debtMinor: 30000,
            overdueMinor: 10000,
        });
    });

    it('keeps currencies apart and judges the limit in the limit currency only', () => {
        const out = aggregatePartnerFinance({
            ...base,
            counterparties: [ref('1')],
            ledger: [
                {
                    counterpartyId: '1',
                    dataAt: at,
                    figures: [
                        { currency: 'RUB', balanceMinor: 100, overdueMinor: 0 },
                        { currency: 'USD', balanceMinor: 900, overdueMinor: 0 },
                    ],
                },
            ],
        });
        expect(out.currencies.map(c => [c.currency, c.debtMinor])).toEqual([
            ['RUB', 100],
            ['USD', 900],
        ]);
        expect(out.usedMinor).toBe(100);
    });

    it('leaves a counterparty without ledger data unknown, not zero', () => {
        const out = aggregatePartnerFinance({
            ...base,
            counterparties: [ref('1'), ref('2')],
            ledger: [{ counterpartyId: '1', dataAt: at, figures: [] }],
        });
        expect(out.counterpartiesWithoutData).toBe(1);
        expect(out.counterparties.find(c => c.counterpartyId === '2')).toMatchObject({
            hasData: false,
            usedMinor: null,
        });
        expect(out.usedMinor).toBe(0);
    });

    it('has no used figure when nothing has data, and the oldest update is the data date', () => {
        const empty = aggregatePartnerFinance({ ...base, counterparties: [ref('1')], ledger: [] });
        expect(empty.usedMinor).toBeNull();
        expect(empty.availableMinor).toBeNull();
        expect(empty.dataAsOf).toBeNull();
        const old = new Date('2026-12-01T00:00:00Z');
        const out = aggregatePartnerFinance({
            ...base,
            counterparties: [ref('1'), ref('2')],
            ledger: [
                { counterpartyId: '1', dataAt: at, figures: [] },
                { counterpartyId: '2', dataAt: old, figures: [] },
            ],
        });
        expect(out.dataAsOf).toEqual(old);
        expect(out.exchangeAsOf).toBeNull();
        const live = new Date('2026-12-28T06:00:00Z');
        expect(
            aggregatePartnerFinance({ ...base, counterparties: [], ledger: [], exchangeAsOf: live })
                .exchangeAsOf,
        ).toEqual(live);
    });

    it('treats an empty or zero partner limit as prepayment and reports a negative available over the limit', () => {
        const ledger = [
            {
                counterpartyId: '1',
                dataAt: at,
                figures: [{ currency: 'RUB', balanceMinor: 150000, overdueMinor: 0 }],
            },
        ];
        const none = aggregatePartnerFinance({
            ...base,
            partnerLimit: null,
            counterparties: [ref('1')],
            ledger,
        });
        expect(none).toMatchObject({
            hasCredit: false,
            creditLimitMinor: null,
            availableMinor: null,
        });
        const over = aggregatePartnerFinance({ ...base, counterparties: [ref('1')], ledger });
        expect(over.availableMinor).toBe(-50000);
    });

    it('reads the counterparty limit in minor units and hides a zero limit', () => {
        const out = aggregatePartnerFinance({
            ...base,
            counterparties: [ref('1', 500), ref('2', 0)],
            ledger: [],
        });
        expect(out.counterparties.map(c => c.limitMinor)).toEqual([50000, null]);
    });

    it('takes the aging buckets of the currency', () => {
        const out = aggregatePartnerFinance({
            ...base,
            aging: [
                {
                    currency: 'RUB',
                    notDueMinor: 1,
                    overdue1to30Minor: 2,
                    overdue31to60Minor: 3,
                    overdueOver60Minor: 4,
                },
            ],
            counterparties: [ref('1')],
            ledger: [
                {
                    counterpartyId: '1',
                    dataAt: at,
                    figures: [{ currency: 'RUB', balanceMinor: 10, overdueMinor: 9 }],
                },
            ],
        });
        expect(out.currencies[0]).toMatchObject({ notDueMinor: 1, overdueOver60Minor: 4 });
        expect(debtOf(-1)).toBe(0);
    });
});
