import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { assertWithinCeiling, ceilingFor, totalDaysUntil } from '../../reservation-days-ceiling';
import { ReservationDaysCeilingService } from '../../reservation-days-ceiling.service';

const DAY = 24 * 60 * 60 * 1000;
const ctx = {} as RequestContext;

describe('ceilingFor', () => {
    it('defaults to 180 days for prepayment and 14 for deferred payment', () => {
        expect(ceilingFor(null, false)).toEqual({ terms: 'prepayment', days: 180 });
        expect(ceilingFor(null, true)).toEqual({ terms: 'deferred', days: 14 });
    });

    it('uses the branch settings when present', () => {
        const settings = { prepaymentMaxReservationDays: 90, deferredMaxReservationDays: 7 };
        expect(ceilingFor(settings, false).days).toBe(90);
        expect(ceilingFor(settings, true).days).toBe(7);
    });
});

describe('assertWithinCeiling', () => {
    const deferred = { terms: 'deferred', days: 14 } as const;

    it('accepts the boundary and refuses one day over, naming the ceiling', () => {
        expect(() => assertWithinCeiling(14, deferred)).not.toThrow();
        expect(() => assertWithinCeiling(15, deferred)).toThrow(
            /deferred order cannot exceed 14 days/,
        );
    });
});

describe('totalDaysUntil', () => {
    it('counts from the original reservation and rounds away stamp drift', () => {
        const created = new Date('2026-01-01T00:00:00Z');
        const expires = new Date(created.getTime() + 10 * DAY + 5);
        expect(totalDaysUntil(created, expires)).toBe(10);
        expect(totalDaysUntil(created, expires, 4)).toBe(14);
    });
});

describe('ReservationDaysCeilingService', () => {
    function build(options: {
        counterparty: { creditLimit: number; paymentDelayDays: number } | null;
        settings?: unknown;
        rows?: Array<{ createdAt: Date; expiresAt: Date }>;
    }): ReservationDaysCeilingService {
        const order = { id: 'order-1', customerId: 'c1', customFields: { branchId: 'branch-a' } };
        const repo = {
            findOne: vi.fn(async () => order),
            find: vi.fn(async () => options.rows ?? []),
        };
        return new ReservationDaysCeilingService(
            { getRepository: () => repo } as never,
            { getForCustomer: async () => options.counterparty } as never,
            { resolveEffective: async () => options.settings ?? null } as never,
        );
    }

    const order = { customerId: 'c1', customFields: { branchId: 'branch-a' } } as never;
    const prepaid = { creditLimit: 0, paymentDelayDays: 0 };
    const credit = { creditLimit: 1000, paymentDelayDays: 5 };

    it('judges a no-limit buyer as prepayment and a limit-and-delay buyer as deferred', async () => {
        await expect(
            build({ counterparty: prepaid }).assertReservable(ctx, order, 180),
        ).resolves.toBeUndefined();
        await expect(
            build({ counterparty: prepaid }).assertReservable(ctx, order, 181),
        ).rejects.toThrow('180 days');
        await expect(
            build({ counterparty: credit }).assertReservable(ctx, order, 14),
        ).resolves.toBeUndefined();
        await expect(
            build({ counterparty: credit }).assertReservable(ctx, order, 15),
        ).rejects.toThrow('14 days');
    });

    it('a limit without a payment delay is still prepayment', async () => {
        const half = { creditLimit: 1000, paymentDelayDays: 0 };
        await expect(
            build({ counterparty: half }).assertReservable(ctx, order, 100),
        ).resolves.toBeUndefined();
    });

    it('applies the stricter deferred ceiling when the order has no counterparty', async () => {
        await expect(
            build({ counterparty: null }).assertReservable(ctx, order, 15),
        ).rejects.toThrow('14 days');
    });

    it('takes the ceiling from the branch settings', async () => {
        const settings = { deferredMaxReservationDays: 7 };
        await expect(
            build({ counterparty: credit, settings }).assertReservable(ctx, order, 8),
        ).rejects.toThrow('7 days');
    });

    it('checks an extension against the total from the original reservation', async () => {
        const created = new Date('2026-01-01T00:00:00Z');
        const rows = [{ createdAt: created, expiresAt: new Date(created.getTime() + 10 * DAY) }];
        const service = build({ counterparty: credit, rows });
        await expect(service.assertExtendable(ctx, 'order-1', 4)).resolves.toBeUndefined();
        await expect(service.assertExtendable(ctx, 'order-1', 5)).rejects.toThrow('requested 15');
    });

    it('refuses when any active row would pass the ceiling', async () => {
        const created = new Date('2026-01-01T00:00:00Z');
        const rows = [
            { createdAt: created, expiresAt: new Date(created.getTime() + 3 * DAY) },
            { createdAt: created, expiresAt: new Date(created.getTime() + 12 * DAY) },
        ];
        await expect(
            build({ counterparty: credit, rows }).assertExtendable(ctx, 'order-1', 3),
        ).rejects.toThrow('14 days');
    });
});
