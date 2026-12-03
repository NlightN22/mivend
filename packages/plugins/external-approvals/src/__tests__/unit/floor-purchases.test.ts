import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { bodyHash } from '../../canonical-json';
import { buildFloorRequestBody } from '../../floor-request-body';
import { purchasePeriods } from '../../floor-purchases';
import { FloorPurchasesService } from '../../floor-purchases.service';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import { bodyOptions } from '../fixtures/credit-facts';
import { floorFacts } from '../fixtures/floor-facts';

const ctx = {} as RequestContext;
const NOW = new Date('2026-12-02T10:30:00Z');
const base = { ...floorFacts, counterpartyId: 42 };
const url = 'https://manager.example.com';

function service(
    sales: (p: { from: Date; to: Date }) => Promise<unknown>,
    lines: () => Promise<unknown>,
): FloorPurchasesService {
    return new FloorPurchasesService(
        { forCounterparty: (_c: unknown, _id: string, p: never) => sales(p) } as never,
        { forProducts: lines } as never,
    );
}

describe('purchasePeriods', () => {
    it('ends at the start of the next UTC day, exclusive', () => {
        const [d30, m6] = purchasePeriods(NOW);
        expect(d30.to.toISOString()).toBe('2026-12-03T00:00:00.000Z');
        expect(d30.from.toISOString()).toBe('2026-11-03T00:00:00.000Z');
        expect(m6.from.toISOString()).toBe('2026-06-03T00:00:00.000Z');
        expect(m6.to).toEqual(d30.to);
    });

    it('clamps the month day instead of overflowing', () => {
        const [, m6] = purchasePeriods(new Date('2026-08-30T12:00:00Z'));
        expect(m6.from.toISOString()).toBe('2026-02-28T00:00:00.000Z');
    });
});

describe('FloorPurchasesService.enrich', () => {
    const totals = { netSalesRub: '1500.50', realizationCount: 3 };
    const rows = [
        { productErpId: 'product-erp-1', period: '30d', quantity: 4, amountMinor: 40_000 },
        { productErpId: 'product-erp-1', period: '6m', quantity: 9, amountMinor: 90_050 },
    ];

    it('adds client periods and per-line purchases, zero for a product never bought', async () => {
        const out = await service(
            async () => totals,
            async () => rows,
        ).enrich(ctx, base, url, NOW);
        expect(out.clientPurchases).toEqual({
            clientUrl: 'https://manager.example.com/customers/42',
            periods: [
                {
                    code: '30d',
                    from: '2026-11-03',
                    to: '2026-12-03',
                    amount: 1500.5,
                    ordersCount: 3,
                },
                {
                    code: '6m',
                    from: '2026-06-03',
                    to: '2026-12-03',
                    amount: 1500.5,
                    ordersCount: 3,
                },
            ],
        });
        expect(out.lines[0].purchases).toEqual([
            { period: '30d', quantity: 4, amountKopecks: 40_000 },
            { period: '6m', quantity: 9, amountKopecks: 90_050 },
        ]);
        expect(out.lines[1].purchases).toEqual([
            { period: '30d', quantity: 0, amountKopecks: 0 },
            { period: '6m', quantity: 0, amountKopecks: 0 },
        ]);
    });

    it('leaves a field out, never zero, when a lookup fails', async () => {
        const out = await service(
            async () => null,
            async () => {
                throw new Error('db down');
            },
        ).enrich(ctx, base, url, NOW);
        expect(out).not.toHaveProperty('clientPurchases');
        expect(out.lines.every(l => l.purchases === undefined)).toBe(true);
    });

    it('keeps the period that answered when the other one did not', async () => {
        const sales = vi.fn(async (p: { from: Date }) =>
            p.from.getUTCMonth() === 5 ? null : totals,
        );
        const out = await service(sales, async () => []).enrich(ctx, base, url, NOW);
        expect(out.clientPurchases?.periods.map(p => p.code)).toEqual(['30d']);
    });

    it('does not wait for a lookup that hangs beyond the timeout', async () => {
        vi.useFakeTimers();
        const never = new Promise<never>(() => undefined);
        const pending = service(
            () => never,
            () => never,
        ).enrich(ctx, base, url, NOW);
        await vi.advanceTimersByTimeAsync(3_001);
        const out = await pending;
        vi.useRealTimers();
        expect(out).not.toHaveProperty('clientPurchases');
        expect(out.lines[0].purchases).toBeUndefined();
    });

    it('omits the client link without a manager portal url or a counterparty id', async () => {
        const out = await service(
            async () => totals,
            async () => [],
        ).enrich(ctx, base, undefined, NOW);
        expect(out.clientPurchases).not.toHaveProperty('clientUrl');
    });
});

describe('analytics circuit breaker', () => {
    it('skips analytics for a minute after a failed call, lines are still read', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
        const sales = vi.fn(async () => null);
        const lines = vi.fn(async () => []);
        const svc = service(sales, lines);
        await svc.enrich(ctx, base, url, NOW);
        expect(sales).toHaveBeenCalledTimes(2);
        await svc.enrich(ctx, base, url, NOW);
        expect(sales).toHaveBeenCalledTimes(2);
        expect(lines).toHaveBeenCalledTimes(2);
        vi.setSystemTime(new Date(NOW.getTime() + 61_000));
        await svc.enrich(ctx, base, url, NOW);
        expect(sales).toHaveBeenCalledTimes(4);
        vi.useRealTimers();
    });
});

describe('floor request body with purchases', () => {
    const rows = [
        { productErpId: 'product-erp-1', period: '30d', quantity: 4, amountMinor: 40_050 },
    ];

    it('emits decimals, passes the request contract and keeps the body hash', async () => {
        const enriched = await service(
            async () => ({ netSalesRub: '10.00', realizationCount: 1 }),
            async () => rows,
        ).enrich(ctx, base, url, NOW);
        const body = buildFloorRequestBody(enriched, 1, { ...bodyOptions, managerPublicUrl: url });
        expect(body.lines[0].purchases?.[0]).toEqual({ period: '30d', quantity: 4, amount: 400.5 });
        expect(body.clientPurchases?.periods[0].amount).toBe(10);
        expect(approvalBodyViolations(body, NOW)).toEqual([]);
        const plain = buildFloorRequestBody(base, 1, { ...bodyOptions, managerPublicUrl: url });
        expect(bodyHash(body)).toBe(bodyHash(plain));
    });

    it('emits neither field without facts', () => {
        const body = buildFloorRequestBody(base, 1, bodyOptions);
        expect(body).not.toHaveProperty('clientPurchases');
        expect(body.lines[0]).not.toHaveProperty('purchases');
    });
});
