import { describe, expect, it } from 'vitest';

import { useCreditPlacementHarness } from './credit-placement.harness';
import type { PlacementDecision } from '../../placement-policy';

const h = useCreditPlacementHarness('partner_credit');

async function twoBuyers(
    limit: string | null,
    balanceA = 0,
    balanceB = 0,
    poolA = 500_000,
): Promise<{
    a: Awaited<ReturnType<typeof h.addBuyer>>;
    b: Awaited<ReturnType<typeof h.addBuyer>>;
}> {
    const a = await h.addBuyer(poolA, balanceA);
    const b = await h.addBuyer(500_000, balanceB);
    await h.addPartner(limit, [a.counterpartyId, b.counterpartyId]);
    return { a, b };
}

describe('partner-level amount check at an order (real Postgres)', () => {
    it('sums the balances of all the partner counterparties against the partner limit', async () => {
        const { a } = await twoBuyers('100000', 60_000, 30_000);
        expect((await h.place(a, 5_000)).decision.creditLimitExceeded).toBe(false);
        expect((await h.place(a, 15_000)).decision.creditLimitExceeded).toBe(true);
    });

    it('counts the open orders of a sibling counterparty', async () => {
        const { a, b } = await twoBuyers('100000');
        await h.addOrder(b, 70_000);
        expect((await h.place(a, 40_000)).decision.creditLimitExceeded).toBe(true);
        expect((await h.place(a, 25_000)).decision.creditLimitExceeded).toBe(false);
    });

    it('lets the partner limit decide even when the counterparty pool is far larger', async () => {
        const { a } = await twoBuyers('50000', 0, 0, 900_000);
        expect((await h.place(a, 60_000)).decision.creditLimitExceeded).toBe(true);
    });

    it('does not let the overpayment of one counterparty open room for another', async () => {
        const { b } = await twoBuyers('100000', -50_000, 90_000);
        expect((await h.place(b, 20_000)).decision.creditLimitExceeded).toBe(true);
    });

    it.each([null, '0'])('is prepayment when the partner limit is %s', async limit => {
        const { a } = await twoBuyers(limit, 0, 0, 900_000);
        const { decision } = await h.place(a, 50_000);
        expect(decision).toMatchObject({ route: 'erp-now', creditLimitExceeded: false });
        const preview = await h.placement.preview(h.ctx, h.orderOf(a, 50_000));
        expect(preview).toMatchObject({ limitControlled: false, level: 'partner' });
    });

    it('keeps the old pool check for a counterparty without a partner', async () => {
        const solo = await h.addBuyer(100_000);
        expect((await h.place(solo, 150_000)).decision.creditLimitExceeded).toBe(true);
    });

    it('keeps the term on the counterparty: no payment delay is prepayment', async () => {
        const a = await h.addBuyer(500_000, 0, 0);
        await h.addPartner('100000', [a.counterpartyId]);
        expect((await h.place(a, 900_000)).decision.creditLimitExceeded).toBe(false);
    });
});

describe('credit summary for the cards equals what the check uses', () => {
    it('shows the partner level sum, balances and open orders, as the check does', async () => {
        const { a, b } = await twoBuyers('100000', 20_000, 30_000);
        await h.addOrder(b, 10_000);
        const summary = await h.summaries.forCounterparty(h.ctx, {
            id: a.counterpartyId,
            creditLimit: 500_000,
            creditBalance: 20_000,
            paymentDelayDays: 14,
        });
        expect(summary).toEqual({
            level: 'partner',
            hasCredit: true,
            limit: 100_000,
            used: 60_000,
            available: 40_000,
        });
        const [row] = await h.run(`SELECT "partnerId" FROM partner_counterparty LIMIT 1`);
        expect(await h.summaries.forPartner(h.ctx, Number(row.partnerId))).toEqual(summary);
    });

    it('shows no credit for an empty partner limit and the pool for a lone counterparty', async () => {
        const { a } = await twoBuyers(null);
        const empty = await h.summaries.forCounterparty(h.ctx, {
            id: a.counterpartyId,
            creditLimit: 500_000,
            creditBalance: 0,
            paymentDelayDays: 14,
        });
        expect(empty).toMatchObject({ level: 'partner', hasCredit: false, limit: 0 });
        const solo = await h.addBuyer(100_000, 25_000);
        expect(
            await h.summaries.forCounterparty(h.ctx, {
                id: solo.counterpartyId,
                creditLimit: 100_000,
                creditBalance: 25_000,
                paymentDelayDays: 14,
            }),
        ).toEqual({
            level: 'counterparty',
            hasCredit: true,
            limit: 100_000,
            used: 25_000,
            available: 75_000,
        });
    });
});

describe('partner lock (concurrent writers, real Postgres)', () => {
    async function placeAndPay(
        buyer: Awaited<ReturnType<typeof h.addBuyer>>,
        orderId: number,
    ): Promise<PlacementDecision> {
        return h.connection.withTransaction({}, async tx => {
            const result = await h.placement.place(
                tx as never,
                {
                    id: orderId,
                    totalWithTax: 6_000_000,
                    customer: { id: buyer.customerId },
                } as never,
                'cash',
                {},
            );
            await (tx as { qr: { query: (s: string, p: unknown[]) => Promise<unknown> } }).qr.query(
                `INSERT INTO payment ("orderId", method, state, amount, metadata) VALUES ($1, 'cash', 'Authorized', 6000000, $2)`,
                [orderId, JSON.stringify(result.metadata)],
            );
            return result.decision;
        });
    }

    it('lets only one of two counterparties of one partner pass when both orders race', async () => {
        const { a, b } = await twoBuyers('100000');
        const first = await h.addOrderRow(a, 60_000);
        const second = await h.addOrderRow(b, 60_000);
        const decisions = await Promise.all([placeAndPay(a, first), placeAndPay(b, second)]);
        expect(decisions.filter(d => !d.creditLimitExceeded)).toHaveLength(1);
        expect(decisions.filter(d => d.creditLimitExceeded)).toHaveLength(1);
    });
});
