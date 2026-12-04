import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ceilingFor, clampToCeiling } from '../../reservation-days-ceiling';
import { ReservationDaysCeilingService } from '../../reservation-days-ceiling.service';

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

describe('clampToCeiling', () => {
    it('cuts an automatic TTL to the ceiling and leaves a shorter one', () => {
        const deferred = { terms: 'deferred', days: 14 } as const;
        expect(clampToCeiling(30, deferred)).toBe(14);
        expect(clampToCeiling(14, deferred)).toBe(14);
        expect(clampToCeiling(3, deferred)).toBe(3);
    });
});

describe('ReservationDaysCeilingService', () => {
    const order = { id: 'order-1', customFields: { branchId: 'branch-a' } } as never;

    function build(prepaid: boolean, settings: unknown = null): ReservationDaysCeilingService {
        return new ReservationDaysCeilingService(
            { isPrepaid: async () => prepaid } as never,
            { resolveEffective: async () => settings } as never,
        );
    }

    it('cuts an automatic TTL by the order state', async () => {
        expect(await build(false).clampDays(ctx, order, 30)).toBe(14);
        expect(await build(true).clampDays(ctx, order, 30)).toBe(30);
        expect(await build(true).clampDays(ctx, order, 200)).toBe(180);
    });

    it('takes the ceiling from the branch settings', async () => {
        expect(
            await build(false, { deferredMaxReservationDays: 7 }).clampDays(ctx, order, 30),
        ).toBe(7);
    });
});
