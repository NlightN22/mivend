import { describe, expect, it, vi } from 'vitest';

import { CustomerBaseAnalyticsService } from '../../customer-base/customer-base-analytics.service';
import type { CustomerBaseClient } from '../../customer-base/customer-base.client';
import { noUnitFilters } from '../../customer-base/customer-base.types';
import type { ActiveUnitCountRequest } from '../../customer-base/customer-base.types';
import { OrderMetricsError } from '../../order-analytics/order-metrics.types';

const request = (sizes: number[]): ActiveUnitCountRequest => ({
    from: new Date('2026-11-01T00:00:00Z'),
    to: new Date('2026-12-01T00:00:00Z'),
    timeZone: 'UTC',
    threshold: '',
    filters: noUnitFilters(),
    sets: sizes.map((size, i) => ({ setId: `s${i}`, unitIds: Array(size).fill('u') })),
});

const over = (call: () => Promise<unknown>): CustomerBaseAnalyticsService =>
    new CustomerBaseAnalyticsService({
        getActiveUnitCount: vi.fn(call),
    } as unknown as CustomerBaseClient);

describe('CustomerBaseAnalyticsService.countActiveUnits', () => {
    it('returns the rows of the call', async () => {
        const rows = [{ setId: 's0', periodStart: null, activeUnits: 3 }];
        const result = await over(async () => rows).countActiveUnits(request([5]));
        expect(result).toEqual({ outcome: 'OK', rows });
    });

    it('answers TOO_LARGE without a call when the ids of all sets pass 50,000', async () => {
        const client = { getActiveUnitCount: vi.fn() };
        const service = new CustomerBaseAnalyticsService(client as unknown as CustomerBaseClient);
        expect((await service.countActiveUnits(request([30_000, 20_001]))).outcome).toBe(
            'TOO_LARGE',
        );
        expect(client.getActiveUnitCount).not.toHaveBeenCalled();
        expect((await service.countActiveUnits(request([30_000, 20_000]))).outcome).toBe('OK');
    });

    it.each([
        ['NOT_CONFIGURED', 'NOT_CONFIGURED'],
        ['TOO_LARGE', 'TOO_LARGE'],
        ['UNAVAILABLE', 'UNAVAILABLE'],
    ])('maps a %s failure to %s with no rows', async (kind, outcome) => {
        const service = over(async () => {
            throw new OrderMetricsError(kind as never, 'x');
        });
        expect(await service.countActiveUnits(request([1]))).toEqual({ outcome, rows: [] });
    });

    it('refuses more than 200 single-unit counterparties loudly, without a call', async () => {
        const client = { getActiveUnitCount: vi.fn().mockResolvedValue([]) };
        const service = new CustomerBaseAnalyticsService(client as unknown as CustomerBaseClient);
        const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `c${i}`);
        const asked = (n: number): ActiveUnitCountRequest => ({
            ...request([1]),
            unit: 'DELIVERY_POINT',
            singleUnitCounterpartyIds: ids(n),
        });
        await expect(service.countActiveUnits(asked(201))).rejects.toThrow(/At most 200/);
        expect(client.getActiveUnitCount).not.toHaveBeenCalled();
        expect((await service.countActiveUnits(asked(200))).outcome).toBe('OK');
    });
});
