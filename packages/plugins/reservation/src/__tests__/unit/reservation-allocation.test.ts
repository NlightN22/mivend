import type { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { allocateReservationRows, holdExpiry } from '../../reservation-allocation';
import { pickLocationWithMostFreeStock } from '../../reservation-location-picker';

vi.mock('../../reservation-location-picker', () => ({ pickLocationWithMostFreeStock: vi.fn() }));

const picker = vi.mocked(pickLocationWithMostFreeStock);
const connection = {
    getRepository: () => ({
        create: (row: object) => row,
        createQueryBuilder: () => ({
            select: vi.fn().mockReturnThis(),
            where: vi.fn().mockReturnThis(),
            andWhere: vi.fn().mockReturnThis(),
            getRawOne: vi.fn(async () => ({ max: null })),
        }),
    }),
} as unknown as TransactionalConnection;
const ctx = {} as RequestContext;
const params = { branchId: 'branch-a', reservationDays: 3, trigger: 'manual' as const };

function orderOf(...lines: Array<[string, string, number]>): Order {
    return {
        id: 'order-1',
        lines: lines.map(([id, productVariantId, quantity]) => ({
            id,
            productVariantId,
            quantity,
        })),
    } as unknown as Order;
}

describe('allocateReservationRows', () => {
    beforeEach(() => picker.mockReset());

    it('reserves the free part of a short line and reports the shortfall', async () => {
        picker.mockResolvedValue({ stockLocationId: 'loc-1', available: 3 });
        const { rows, shortfalls } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 5]),
            ['loc-1'],
            params,
        );
        expect(rows.map(r => r.quantity)).toEqual([3]);
        expect(shortfalls).toEqual([
            { orderLineId: 'l1', productVariantId: 'v1', required: 5, available: 3 },
        ]);
    });

    it('gives a fully covered line its full quantity and no shortfall', async () => {
        picker.mockResolvedValue({ stockLocationId: 'loc-1', available: 9 });
        const { rows, shortfalls } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 5]),
            ['loc-1'],
            params,
        );
        expect(rows.map(r => r.quantity)).toEqual([5]);
        expect(shortfalls).toEqual([]);
    });

    it.each([0, -4, -Infinity])('writes no row when free stock is %s', async available => {
        picker.mockResolvedValue({ stockLocationId: 'loc-1', available });
        const { rows, shortfalls } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 2]),
            ['loc-1'],
            params,
        );
        expect(rows).toEqual([]);
        expect(shortfalls).toEqual([
            { orderLineId: 'l1', productVariantId: 'v1', required: 2, available: 0 },
        ]);
    });

    it('shares one held map between lines of the same variant, so the second sees what the first took', async () => {
        picker.mockImplementation(async (_c, _x, _v, _ids, options) => {
            const held = options?.held?.get('loc-1') ?? 0;
            return { stockLocationId: 'loc-1', available: 5 - held };
        });
        const { rows } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 3], ['l2', 'v1', 3]),
            ['loc-1'],
            params,
        );
        expect(rows.map(r => r.quantity)).toEqual([3, 2]);
    });

    it('passes the lock and the candidate locations to the picker unchanged', async () => {
        picker.mockResolvedValue({ stockLocationId: 'loc-2', available: 1 });
        const { rows } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 1]),
            ['loc-1', 'loc-2'],
            params,
        );
        expect(picker).toHaveBeenCalledWith(
            connection,
            ctx,
            'v1',
            ['loc-1', 'loc-2'],
            expect.objectContaining({ lock: true }),
        );
        expect(rows[0].stockLocationId).toBe('loc-2');
    });
});

describe('soft holds', () => {
    beforeEach(() => picker.mockReset());

    it('allocates soft rows with the soft status, the soft creation method and a minutes-long hold', async () => {
        picker.mockResolvedValue({ stockLocationId: 'loc-1', available: 3 });
        const { rows } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 5]),
            ['loc-1'],
            { ...params, reservationDays: 0, trigger: 'soft-hold', soft: { holdMinutes: 60 } },
        );
        expect(rows.map(r => [r.status, r.quantity, r.creationMethod])).toEqual([
            ['soft', 3, 'soft-hold'],
        ]);
        expect(rows[0]!.expiresAt.getTime() - rows[0]!.reservedAt.getTime()).toBe(60 * 60 * 1000);
    });

    it('keeps normal allocations active and day-based', async () => {
        picker.mockResolvedValue({ stockLocationId: 'loc-1', available: 9 });
        const { rows } = await allocateReservationRows(
            connection,
            ctx,
            orderOf(['l1', 'v1', 5]),
            ['loc-1'],
            params,
        );
        expect(rows[0]!.status).toBe('active');
    });

    it('holdExpiry uses minutes for a soft hold and days otherwise', () => {
        const now = new Date('2026-01-01T00:00:00Z');
        expect(holdExpiry(now, { ...params, soft: { holdMinutes: 90 } }).toISOString()).toBe(
            '2026-01-01T01:30:00.000Z',
        );
        expect(holdExpiry(now, params).toISOString()).toBe('2026-01-04T00:00:00.000Z');
    });
});
