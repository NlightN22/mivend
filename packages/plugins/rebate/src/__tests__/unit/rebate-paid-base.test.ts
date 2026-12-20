import { describe, expect, it } from 'vitest';

import { RebateFactPort } from '../../rebate-fact-source';
import { saleIds, unpaidOf } from '../../rebate-paid-base';
import { RebatePaymentPort } from '../../rebate-payment-port';
import type { SalesLine } from '../../rebate-sales-lines';

const ctx = {} as never;
const line = (
    documentId: string,
    baseAmount: number,
    extra: Partial<SalesLine> = {},
): SalesLine => ({
    documentId,
    documentType: 'sale',
    documentDate: '2027-02-01',
    documentNumber: null,
    baseDocumentId: null,
    productErpId: 'p1',
    quantity: 1000,
    baseAmount,
    ...extra,
});
const owner = { kind: 'agreement', uuid: 'a' } as const;

function ports(lines: SalesLine[] | null, shares: Map<string, number> | null) {
    const facts = new RebateFactPort();
    facts.register({
        turnover: async () => ({ amount: 1000, dataDate: new Date('2027-02-02') }),
        boughtItems: async () => [],
    });
    facts.useLines({ lines: async () => lines } as never);
    const payments = new RebatePaymentPort(facts);
    payments.register({ paidShares: async () => shares, overdueDebt: async () => 0 });
    return facts;
}

describe('paid base', () => {
    it('counts each sale by its paid fraction, a sale the ledger does not know as unpaid', () => {
        const lines = [line('s1', 600), line('s2', 400), line('s3', 100)];
        expect(
            unpaidOf(
                lines,
                new Map([
                    ['s1', 1],
                    ['s2', 0.25],
                ]),
            ),
        ).toEqual({ amount: 400, grams: 0 });
        expect(saleIds(lines)).toEqual(['s1', 's2', 's3']);
    });

    it('lowers the sale a return names, not another one', () => {
        const lines = [
            line('s1', 1000),
            line('r1', -200, { documentType: 'return', baseDocumentId: 's1' }),
        ];
        expect(saleIds(lines)).toEqual(['s1']);
        expect(unpaidOf(lines, new Map([['s1', 0.5]])).amount).toBe(400);
    });

    it('leaves the unpaid money out of the turnover and says how much', async () => {
        const facts = ports([line('s1', 600), line('s2', 400)], new Map([['s1', 1]]));
        expect(
            await facts.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-03-31', owner, true),
        ).toMatchObject({
            amount: 600,
            unpaidAmount: 400,
        });
    });

    it('is unknown when the lines or the payments cannot be read, never the whole turnover', async () => {
        expect(
            await ports(null, new Map()).turnover(ctx, 'p', 'RUB', 'a', 'b', owner, true),
        ).toBeNull();
        expect(
            await ports([line('s1', 1)], null).turnover(ctx, 'p', 'RUB', 'a', 'b', owner, true),
        ).toBeNull();
    });

    it('keeps the shipped turnover without a payment source', async () => {
        const facts = new RebateFactPort();
        facts.register({
            turnover: async () => ({ amount: 1000, dataDate: new Date() }),
            boughtItems: async () => [],
        });
        facts.useLines({ lines: async () => [line('s1', 1000)] } as never);
        expect(await facts.turnover(ctx, 'p', 'RUB', 'a', 'b', owner, true)).toMatchObject({
            amount: 1000,
        });
    });
});
