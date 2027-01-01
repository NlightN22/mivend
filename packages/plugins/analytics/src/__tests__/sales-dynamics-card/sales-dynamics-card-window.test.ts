import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { SalesAmount, SalesTurnoverRow } from '../../sales-analytics/sales-metrics.types';
import { SalesDynamicsCardService } from '../../sales-dynamics-card/sales-dynamics-card.service';
import {
    monthToDate,
    monthToDateTiles,
    units,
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

const span = (r: { from: Date; to: Date }): string => `${iso(r.from)}..${iso(r.to)}`;

describe('monthToDate', () => {
    it('compares the complete days 1..N (today minus one) with the same days of the other months', () => {
        const w = at('2027-01-14T10:00:00Z', '2027-01-01')!;
        expect(w.days).toBe(13);
        expect(span(w.current)).toBe('2027-01-01..2027-01-14');
        expect(span(w.previous)).toBe('2026-12-01..2026-12-14');
        expect(span(w.yearAgo)).toBe('2026-01-01..2026-01-14');
    });

    it('has no complete day on the first day of the month, in the business time zone', () => {
        expect(at('2026-12-31T22:00:00Z', '2027-01-01')?.days).toBe(0);
        expect(at('2027-01-01T10:00:00Z', '2027-01-01')?.days).toBe(0);
    });

    it('has one complete day on day 2', () => {
        const w = at('2027-01-02T10:00:00Z', '2027-01-01')!;
        expect(w.days).toBe(1);
        expect(span(w.current)).toBe('2027-01-01..2027-01-02');
    });

    it('caps the previous month when it is shorter (31 Mar against Feb) and reports the capped days', () => {
        const w = at('2027-03-31T09:00:00Z', '2027-03-01')!;
        expect(w.days).toBe(30);
        expect(span(w.current)).toBe('2027-03-01..2027-03-31');
        expect(span(w.previous)).toBe('2027-02-01..2027-03-01');
        expect([w.previousDays, w.yearAgoDays]).toEqual([28, 30]);
    });

    it('counts a leap 29 Feb previous month in full and caps it below 29 days only when N is larger', () => {
        const w = at('2028-03-31T09:00:00Z', '2028-03-01')!;
        expect(span(w.previous)).toBe('2028-02-01..2028-03-01');
        expect(w.previousDays).toBe(29);
        expect(w.yearAgoDays).toBe(30);
    });

    it('reaches 29 Feb as the current day and takes the year ago as 28 Feb', () => {
        const w = at('2028-02-29T09:00:00Z', '2028-02-01')!;
        expect(w.days).toBe(28);
        expect(span(w.current)).toBe('2028-02-01..2028-02-29');
        expect(span(w.previous)).toBe('2028-01-01..2028-01-29');
        expect(span(w.yearAgo)).toBe('2027-02-01..2027-03-01');
        expect(w.yearAgoDays).toBe(28);
    });

    it('stops a leap-year February year-ago window at day N', () => {
        const w = at('2029-02-28T09:00:00Z', '2029-02-01')!;
        expect(span(w.yearAgo)).toBe('2028-02-01..2028-02-28');
    });

    it('differs between months of 30 and 31 days', () => {
        const june = at('2027-06-30T09:00:00Z', '2027-06-01')!;
        expect(june.days).toBe(29);
        expect(span(june.previous)).toBe('2027-05-01..2027-05-30');
        const july = at('2027-07-31T09:00:00Z', '2027-07-01')!;
        expect(july.days).toBe(30);
        expect([july.previousDays, span(july.previous)]).toEqual([30, '2027-06-01..2027-07-01']);
    });

    it('is null for a completed month', () => {
        expect(at('2027-01-14T10:00:00Z', '2026-12-01')).toBeNull();
    });
});

describe('units', () => {
    it('accepts 0, 1 or more fraction digits and signs', () => {
        expect(units('5')).toBe(500n);
        expect(units('5.5')).toBe(550n);
        expect(units('5.')).toBe(500n);
        expect(units('.5')).toBe(50n);
        expect(units('-5.25')).toBe(-525n);
        expect(units('5.255')).toBe(526n);
        expect(units('5.254')).toBe(525n);
        expect(units('-5.255')).toBe(-526n);
    });

    it('rejects anything that is not a number', () => {
        for (const bad of ['', '.', 'abc', '1,5', '1e3', '--1'])
            expect(() => units(bad)).toThrow('Not a decimal amount');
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
        expect(tile.windowDays).toBe(13);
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
            '2026-01-01..2026-01-14',
            '2026-12-01..2026-12-14',
            '2027-01-01..2027-01-14',
        ]);
        expect(c.getSalesDynamics).not.toHaveBeenCalled();
        const tile = card.currencies[0].tile;
        expect(tile?.amount).toBe('100.00');
        expect(tile?.previous.delta).toBe('60.00');
        expect(tile?.windowDays).toBe(13);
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

    it('reads nothing for the tile on the first day and marks it empty, the chart stays', async () => {
        const c = client();
        c.getSalesTurnover.mockResolvedValue(
            turnover([{ ...row('RUB', '5.00'), periodStart: new Date('2026-12-01T00:00:00Z') }]),
        );
        const card = await make(c, '2027-01-01T10:00:00Z').query(ctx, input);
        expect(c.getSalesTurnover).toHaveBeenCalledTimes(1);
        expect(c.getSalesDynamics).not.toHaveBeenCalled();
        expect(card.currencies[0].tile?.windowDays).toBe(0);
        expect(card.currencies[0].series[0].values).toContain('5.00');
    });

    it('does not share the cache between the first day, day 2 and a finished month', async () => {
        const c = client();
        const service = make(c, '2027-01-01T10:00:00Z');
        await service.query(ctx, input);
        service.clock = () => new Date('2027-01-02T10:00:00Z');
        await service.query(ctx, input);
        service.clock = () => new Date('2027-02-03T10:00:00Z');
        c.getSalesDynamics.mockResolvedValue({ rows: [], unresolvedCurrencies: [] });
        await service.query(ctx, input);
        expect(
            c.getSalesTurnover.mock.calls.filter(x => x[0].granularity === 'MONTH'),
        ).toHaveLength(3);
    });

    it('keeps the chart when a tile amount cannot be read as a number', async () => {
        const c = client();
        c.getSalesTurnover.mockImplementation(async (r: { granularity: string }) =>
            r.granularity === 'NONE'
                ? turnover([row('RUB', 'n/a')])
                : turnover([
                      { ...row('RUB', '5.00'), periodStart: new Date('2027-01-01T00:00:00Z') },
                  ]),
        );
        const card = await make(c, '2027-01-14T10:00:00Z').query(ctx, input);
        expect(card.state).toBe('OK');
        expect(card.currencies[0].tile).toBeNull();
    });

    it('reports a shorter compared month in the tile', async () => {
        const c = client();
        const card = await make(c, '2027-03-31T10:00:00Z').query(ctx, {
            ...input,
            from: new Date('2026-04-01T00:00:00Z'),
            to: new Date('2027-04-01T00:00:00Z'),
        });
        const tile = card.currencies[0].tile;
        expect([tile?.windowDays, tile?.previousDays, tile?.yearAgoDays]).toEqual([30, 28, null]);
    });
});
