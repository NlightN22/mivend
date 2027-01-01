import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { SalesAmount, SalesTurnoverRow } from '../../sales-analytics/sales-metrics.types';
import { SalesDynamicsCardService } from '../../sales-dynamics-card/sales-dynamics-card.service';
import {
    monthToDate,
    monthToDateTiles,
} from '../../sales-dynamics-card/sales-dynamics-card-window';

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const amount = (value: string): SalesAmount => ({
    amount: value,
    amountExcludingVatBasis: value,
    documentCount: 1,
    documentsWithoutAmount: 0,
});
const row = (currency: string, value: string): SalesTurnoverRow => ({
    periodStart: null,
    dimensionId: '',
    currency,
    sales: amount(value),
    returns: amount('0.00'),
    corrections: amount('0.00'),
    netSales: amount(value),
});
const at = (date: string, month: string) => monthToDate(month, new Date(date));

describe('monthToDate', () => {
    it('compares days 1..N with days 1..N of the previous month and of the year-ago month', () => {
        const w = at('2027-01-14T10:00:00Z', '2027-01-01');
        expect(w?.days).toBe(14);
        expect([iso(w!.current.from), iso(w!.current.to)]).toEqual(['2027-01-01', '2027-01-15']);
        expect([iso(w!.previous.from), iso(w!.previous.to)]).toEqual(['2026-12-01', '2026-12-15']);
        expect([iso(w!.yearAgo.from), iso(w!.yearAgo.to)]).toEqual(['2026-01-01', '2026-01-15']);
    });

    it('is the first day only on day 1, in the business time zone', () => {
        const w = at('2026-12-31T22:00:00Z', '2027-01-01');
        expect(w?.days).toBe(1);
        expect(iso(w!.current.to)).toBe('2027-01-02');
    });

    it('caps a window by the length of a shorter previous month (31 Mar against Feb)', () => {
        const w = at('2027-03-31T09:00:00Z', '2027-03-01');
        expect(iso(w!.current.to)).toBe('2027-04-01');
        expect([iso(w!.previous.from), iso(w!.previous.to)]).toEqual(['2027-02-01', '2027-03-01']);
        expect([iso(w!.yearAgo.from), iso(w!.yearAgo.to)]).toEqual(['2026-03-01', '2026-04-01']);
    });

    it('counts 29 Feb as 28 Feb against a non-leap year ago, and as a full previous month', () => {
        const w = at('2028-02-29T09:00:00Z', '2028-02-01');
        expect(w?.days).toBe(29);
        expect(iso(w!.current.to)).toBe('2028-03-01');
        expect([iso(w!.previous.from), iso(w!.previous.to)]).toEqual(['2028-01-01', '2028-01-30']);
        expect([iso(w!.yearAgo.from), iso(w!.yearAgo.to)]).toEqual(['2027-02-01', '2027-03-01']);
    });

    it('stops a leap-year February year-ago window at day N', () => {
        const w = at('2029-02-28T09:00:00Z', '2029-02-01');
        expect([iso(w!.yearAgo.from), iso(w!.yearAgo.to)]).toEqual(['2028-02-01', '2028-02-29']);
    });

    it('differs between months of 30 and 31 days', () => {
        const june = at('2027-06-30T09:00:00Z', '2027-06-01');
        expect(iso(june!.previous.to)).toBe('2027-05-31');
        const july = at('2027-07-31T09:00:00Z', '2027-07-01');
        expect(iso(july!.previous.to)).toBe('2027-07-01');
    });

    it('is null for a completed month', () => {
        expect(at('2027-01-14T10:00:00Z', '2026-12-01')).toBeNull();
    });
});

describe('monthToDateTiles', () => {
    const w = at('2027-01-14T10:00:00Z', '2027-01-01')!;

    it('computes exact deltas and percents against the base amounts', () => {
        const tile = monthToDateTiles(
            w,
            [row('RUB', '19527.00')],
            [row('RUB', '6011.00')],
            [row('RUB', '10000.00')],
        ).get('RUB')!;
        expect(tile.amount).toBe('19527.00');
        expect(tile.previous).toEqual({ amount: '6011.00', delta: '13516.00', percent: '224.85' });
        expect(tile.yearAgo).toEqual({ amount: '10000.00', delta: '9527.00', percent: '95.27' });
        expect(tile.windowDays).toBe(14);
    });

    it('leaves the percent empty on a zero base and handles a fall', () => {
        const tile = monthToDateTiles(w, [row('RUB', '50.00')], [], [row('RUB', '200.00')]).get(
            'RUB',
        )!;
        expect(tile.previous).toEqual({ amount: '0.00', delta: '50.00', percent: '' });
        expect(tile.yearAgo).toEqual({ amount: '200.00', delta: '-150.00', percent: '-75.00' });
    });

    it('keeps currencies apart and sums rows of one currency', () => {
        const tiles = monthToDateTiles(
            w,
            [row('RUB', '1.00'), row('RUB', '2.50')],
            [],
            [row('EUR', '3.00')],
        );
        expect([...tiles.keys()].sort()).toEqual(['EUR', 'RUB']);
        expect(tiles.get('RUB')?.amount).toBe('3.50');
        expect(tiles.get('EUR')?.amount).toBe('0.00');
    });
});

describe('SalesDynamicsCardService month-to-date tile', () => {
    const ctx = {} as RequestContext;
    const input = {
        counterpartyErpIds: ['c1'],
        contractErpIds: [],
        from: new Date('2026-02-01T00:00:00Z'),
        to: new Date('2027-02-01T00:00:00Z'),
        brandNames: [],
    };
    const turnover = (rows: SalesTurnoverRow[]) => ({
        rows,
        correctionsWithoutEffect: 0,
        unresolvedCurrencies: [],
    });
    const make = (client: object, now: string): SalesDynamicsCardService => {
        const service = new SalesDynamicsCardService(
            client as never,
            { resolver: async () => (c: string) => c } as never,
            { findManufacturersByExactNames: async () => [] } as never,
        );
        service.clock = () => new Date(now);
        return service;
    };
    const client = (): {
        getSalesTurnover: ReturnType<typeof vi.fn>;
        getSalesDynamics: ReturnType<typeof vi.fn>;
    } => ({
        getSalesTurnover: vi.fn(async (r: { granularity: string; from: Date }) =>
            r.granularity === 'MONTH'
                ? turnover([])
                : turnover([row('RUB', iso(r.from) === '2027-01-01' ? '100.00' : '40.00')]),
        ),
        getSalesDynamics: vi.fn(),
    });

    it('reads three NONE windows for an incomplete month and never GetSalesDynamics', async () => {
        const c = client();
        const card = await make(c, '2027-01-14T10:00:00Z').query(ctx, input);
        const windows = c.getSalesTurnover.mock.calls
            .map(call => call[0])
            .filter(r => r.granularity === 'NONE')
            .map(r => `${iso(r.from)}..${iso(r.to)}`)
            .sort();
        expect(windows).toEqual([
            '2026-01-01..2026-01-15',
            '2026-12-01..2026-12-15',
            '2027-01-01..2027-01-15',
        ]);
        expect(c.getSalesDynamics).not.toHaveBeenCalled();
        const tile = card.currencies[0].tile;
        expect(tile?.amount).toBe('100.00');
        expect(tile?.previous.delta).toBe('60.00');
        expect(tile?.windowDays).toBe(14);
    });

    it('keeps the chart when a tile read fails', async () => {
        const c = client();
        c.getSalesTurnover.mockImplementation(async (r: { granularity: string }) => {
            if (r.granularity === 'NONE') throw new Error('slow');
            return turnover([
                { ...row('RUB', '5.00'), periodStart: new Date('2027-01-01T00:00:00Z') },
            ]);
        });
        const card = await make(c, '2027-01-14T10:00:00Z').query(ctx, input);
        expect(card.state).toBe('OK');
        expect(card.currencies[0].series[0].values).toContain('5.00');
        expect(card.currencies[0].tile).toBeNull();
    });

    it('uses GetSalesDynamics on the whole month once the month is over', async () => {
        const c = client();
        c.getSalesDynamics.mockResolvedValue({ rows: [], unresolvedCurrencies: [] });
        await make(c, '2027-02-03T10:00:00Z').query(ctx, input);
        expect(c.getSalesDynamics).toHaveBeenCalledTimes(1);
        expect(c.getSalesTurnover.mock.calls.every(call => call[0].granularity === 'MONTH')).toBe(
            true,
        );
    });

    it('keeps the answers of different days apart in the cache', async () => {
        const c = client();
        const service = make(c, '2027-01-14T10:00:00Z');
        await service.query(ctx, input);
        const calls = c.getSalesTurnover.mock.calls.length;
        await service.query(ctx, input);
        expect(c.getSalesTurnover.mock.calls.length).toBe(calls);
        service.clock = () => new Date('2027-01-15T10:00:00Z');
        await service.query(ctx, input);
        expect(c.getSalesTurnover.mock.calls.length).toBe(calls * 2);
    });
});
