import { describe, expect, it, vi } from 'vitest';

import { CustomerBaseAnalyticsService } from '../../customer-base/customer-base-analytics.service';
import type { UnitListInput } from '../../customer-base/customer-base-analytics.service';
import type { CustomerBaseClient } from '../../customer-base/customer-base.client';
import type {
    UnitActivityPage,
    UnitActivityRow,
    UnitActivityRequest,
} from '../../customer-base/customer-base.types';
import { OrderMetricsError } from '../../order-analytics/order-metrics.types';

const row = (unitId: string): UnitActivityRow => ({
    unitId,
    lastShipmentDate: null,
    firstShipmentDate: null,
    shipmentDays: 3,
    medianGapDays: null,
    amount: '1.00',
    state: 'FADING',
    daysSinceLast: 5,
    cycleDays: null,
    cycleBasis: null,
    gapsSinceLast: null,
    counterpartyId: unitId,
    deliveryPointId: null,
});
const counts = { ACTIVE: 10, FADING: 4, LOST: 3, NEW: 1 };
const NOW = new Date('2026-12-06T10:00:00Z');
const input = (over: Partial<UnitListInput> = {}): UnitListInput => ({
    counterpartyErpIds: ['x'],
    states: [],
    sort: 'GAPS_SINCE_LAST_DESC' as const,
    skip: 0,
    take: 2,
    timeZone: 'UTC',
    now: NOW,
    ...over,
});

const serviceOver = (
    pages: Array<UnitActivityPage | Error>,
): { service: CustomerBaseAnalyticsService; calls: UnitActivityRequest[] } => {
    const calls: UnitActivityRequest[] = [];
    const queue = [...pages];
    const client = {
        listUnitActivity: vi.fn(async (request: UnitActivityRequest) => {
            calls.push(request);
            const next = queue.shift();
            if (!next) throw new Error('no more pages');
            if (next instanceof Error) throw next;
            return next;
        }),
    } as unknown as CustomerBaseClient;
    return { service: new CustomerBaseAnalyticsService(client), calls };
};

const page = (ids: string[], next = ''): UnitActivityPage => ({
    rows: ids.map(row),
    nextPageToken: next,
    stateCounts: counts,
});

describe('CustomerBaseAnalyticsService', () => {
    it('never calls the service with an empty id list, which would mean everybody', async () => {
        const { service, calls } = serviceOver([]);
        const result = await service.listUnits(input({ counterpartyErpIds: [] }));
        expect(result).toMatchObject({ outcome: 'OK', rows: [], totalItems: 0 });
        expect(calls).toEqual([]);
    });

    it('answers TOO_LARGE without a call above the 50,000 ids of one request', async () => {
        const { service, calls } = serviceOver([]);
        const ids = Array.from({ length: 50_001 }, (_, i) => `c${i}`);
        expect((await service.listUnits(input({ counterpartyErpIds: ids }))).outcome).toBe(
            'TOO_LARGE',
        );
        expect(calls).toEqual([]);
    });

    it('returns the page as the service gave it and the total from the counts of the chosen states', async () => {
        const { service } = serviceOver([page(['a', 'b', 'c'], 'next')]);
        const all = await service.listUnits(input());
        expect(all.rows.map(r => r.unitId)).toEqual(['a', 'b']);
        expect(all.totalItems).toBe(18);
        const { service: two } = serviceOver([page(['a'])]);
        const some = await two.listUnits(input({ states: ['FADING', 'LOST'] }));
        expect(some.totalItems).toBe(7);
        expect(some.stateCounts).toEqual(counts);
    });

    it('walks the pages of 1000 until the asked rows are there, with one identical request', async () => {
        const { service, calls } = serviceOver([page(['a', 'b'], 't1'), page(['c', 'd'], 't2')]);
        const result = await service.listUnits(input({ skip: 2, take: 2 }));
        expect(result.rows.map(r => r.unitId)).toEqual(['c', 'd']);
        expect(calls.map(c => c.pageToken)).toEqual(['', 't1']);
        expect(new Set(calls.map(c => c.pageSize))).toEqual(new Set([1000]));
        expect(calls[0]).toMatchObject({ ...calls[1], pageToken: '' });
    });

    it.each([
        ['TOO_LARGE', 'TOO_LARGE'],
        ['NOT_CONFIGURED', 'NOT_CONFIGURED'],
        ['UNAVAILABLE', 'UNAVAILABLE'],
        ['TIMEOUT', 'UNAVAILABLE'],
        ['UNAUTHENTICATED', 'UNAVAILABLE'],
    ] as const)('a %s answer is the %s outcome with no rows', async (kind, outcome) => {
        const { service } = serviceOver([new OrderMetricsError(kind, 'x')]);
        expect(await service.listUnits(input())).toMatchObject({
            outcome,
            rows: [],
            totalItems: 0,
        });
    });

    it('a bad request is an input error, not an outcome', async () => {
        const { service } = serviceOver([new OrderMetricsError('INVALID_ARGUMENT', 'bad')]);
        await expect(service.listUnits(input())).rejects.toThrow('bad');
    });

    describe('listAllUnits', () => {
        const ask = (over = {}) => ({
            counterpartyErpIds: ['x'],
            days: 30,
            endsDaysAgo: 30,
            timeZone: 'UTC',
            now: NOW,
            ...over,
        });

        it('walks every page and sends the shifted window', async () => {
            const { service, calls } = serviceOver([page(['a', 'b'], 't1'), page(['c'])]);
            const result = await service.listAllUnits(ask());
            expect(result.rows.map(r => r.unitId)).toEqual(['a', 'b', 'c']);
            expect(calls.map(c => c.pageToken)).toEqual(['', 't1']);
            expect(calls[0].to.toISOString()).toBe('2026-11-07T00:00:00.000Z');
            expect(calls[0].from.toISOString()).toBe('2026-10-08T00:00:00.000Z');
        });

        it('answers nothing for no ids and TOO_LARGE over the ceiling', async () => {
            const { service } = serviceOver([]);
            expect(await service.listAllUnits(ask({ counterpartyErpIds: [] }))).toMatchObject({
                outcome: 'OK',
                rows: [],
            });
            const many = Array.from({ length: 50_001 }, (_, i) => String(i));
            expect(await service.listAllUnits(ask({ counterpartyErpIds: many }))).toMatchObject({
                outcome: 'TOO_LARGE',
            });
        });

        it('a failure on a later page answers no rows, never a part', async () => {
            const { service } = serviceOver([
                page(['a'], 't1'),
                new OrderMetricsError('UNAVAILABLE', 'x'),
            ]);
            expect(await service.listAllUnits(ask())).toMatchObject({
                outcome: 'UNAVAILABLE',
                rows: [],
            });
        });
    });
});
