import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import {
    assertExtensionWithinCeiling,
    assertWithinCeiling,
    ceilingFor,
    clampToCeiling,
    totalDaysUntil,
} from '../../reservation-days-ceiling';
import { ReservationDaysCeilingService } from '../../reservation-days-ceiling.service';

const DAY = 24 * 60 * 60 * 1000;
const ctx = {} as RequestContext;

describe('ceilingFor', () => {
    it('defaults to 180 days for prepayment and 14 for deferred payment', () => {
        expect(ceilingFor(null, true)).toEqual({ terms: 'prepayment', days: 180 });
        expect(ceilingFor(null, false)).toEqual({ terms: 'deferred', days: 14 });
    });

    it('uses the branch settings when present', () => {
        const settings = { prepaymentMaxReservationDays: 90, deferredMaxReservationDays: 7 };
        expect(ceilingFor(settings, true).days).toBe(90);
        expect(ceilingFor(settings, false).days).toBe(7);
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

describe('assertExtensionWithinCeiling', () => {
    const deferred = { terms: 'deferred', days: 14 } as const;

    it('refuses past the ceiling with a code and a pointer to the approvals route', () => {
        expect(() => assertExtensionWithinCeiling(14, deferred)).not.toThrow();
        try {
            assertExtensionWithinCeiling(15, deferred);
            expect.unreachable();
        } catch (error) {
            const e = error as { message: string; extensions: Record<string, unknown> };
            expect(e.extensions).toMatchObject({ code: 'RESERVATION_CEILING_EXCEEDED' });
            expect(e.message).toMatch(/cannot exceed 14 days/);
        }
    });
});

describe('clampToCeiling', () => {
    it('cuts an automatic TTL to the ceiling and leaves a shorter one', () => {
        const deferred = { terms: 'deferred', days: 14 } as const;
        expect(clampToCeiling(30, deferred)).toBe(14);
        expect(clampToCeiling(14, deferred)).toBe(14);
        expect(clampToCeiling(3, deferred)).toBe(3);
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
        prepaid: boolean;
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
            { isPrepaid: async () => options.prepaid } as never,
            { resolveEffective: async () => options.settings ?? null } as never,
        );
    }

    const order = { id: 'order-1', customFields: { branchId: 'branch-a' } } as never;

    it('allows 180 days for a prepaid order and refuses 181', async () => {
        const service = build({ prepaid: true });
        await expect(service.assertReservable(ctx, order, 180)).resolves.toBeUndefined();
        await expect(service.assertReservable(ctx, order, 181)).rejects.toThrow('180 days');
    });

    it('allows 14 days for a not prepaid order and refuses 15', async () => {
        const service = build({ prepaid: false });
        await expect(service.assertReservable(ctx, order, 14)).resolves.toBeUndefined();
        await expect(service.assertReservable(ctx, order, 15)).rejects.toThrow('14 days');
    });

    it('cuts an automatic TTL by the order state, not by who reserves', async () => {
        expect(await build({ prepaid: false }).clampDays(ctx, order, 30)).toBe(14);
        expect(await build({ prepaid: true }).clampDays(ctx, order, 30)).toBe(30);
        expect(await build({ prepaid: true }).clampDays(ctx, order, 200)).toBe(180);
    });

    it('takes the ceiling from the branch settings', async () => {
        const settings = { deferredMaxReservationDays: 7 };
        await expect(
            build({ prepaid: false, settings }).assertReservable(ctx, order, 8),
        ).rejects.toThrow('7 days');
    });

    it('checks an extension against the total from the original reservation', async () => {
        const created = new Date('2026-01-01T00:00:00Z');
        const rows = [{ createdAt: created, expiresAt: new Date(created.getTime() + 10 * DAY) }];
        const service = build({ prepaid: false, rows });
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
            build({ prepaid: false, rows }).assertExtendable(ctx, 'order-1', 3),
        ).rejects.toThrow('14 days');
    });
});
