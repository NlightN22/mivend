import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import type { SalesAmount, SalesTurnoverRow } from '../../sales-analytics/sales-metrics.types';
import { buildCurrencies, monthWindow } from '../../sales-dynamics-card/sales-dynamics-card';
import { SalesDynamicsCardService } from '../../sales-dynamics-card/sales-dynamics-card.service';

const amount = (value: string): SalesAmount => ({
    amount: value,
    amountExcludingVatBasis: value,
    documentCount: 1,
    documentsWithoutAmount: 0,
});
const row = (
    month: string,
    currency: string,
    value: string,
    dimensionId = '',
): SalesTurnoverRow => ({
    periodStart: new Date(`${month}T00:00:00Z`),
    dimensionId,
    currency,
    sales: amount(value),
    returns: amount('0.00'),
    corrections: amount('0.00'),
    netSales: amount(value),
});
const change = { amount: '100.00', delta: '20.00', percent: '' };

describe('monthWindow', () => {
    it('lists whole months and refuses a window that is not whole months', () => {
        expect(
            monthWindow(new Date('2026-11-01T00:00:00Z'), new Date('2027-02-01T00:00:00Z')),
        ).toEqual(['2026-11-01', '2026-12-01', '2027-01-01']);
        expect(
            monthWindow(new Date('2026-11-02T00:00:00Z'), new Date('2027-02-01T00:00:00Z')),
        ).toBeNull();
        expect(
            monthWindow(new Date('2027-02-01T00:00:00Z'), new Date('2027-02-01T00:00:00Z')),
        ).toBeNull();
    });
});

describe('buildCurrencies', () => {
    it('fills months without sales with zeros and keeps each currency apart', () => {
        const months = ['2026-11-01', '2026-12-01', '2027-01-01'];
        const result = buildCurrencies(
            months,
            [
                row('2026-12-01', 'RUB', '10.00'),
                row('2026-12-01', 'EUR', '1.00'),
                row('2026-12-01', 'RUB', '5.50'),
            ],
            () => 'Total',
            [
                {
                    periodStart: null,
                    dimensionId: '',
                    currency: 'RUB',
                    amount: '15.50',
                    documentCount: 2,
                    previous: change,
                    yearAgo: change,
                },
            ],
        );
        expect(result.map(c => c.currency)).toEqual(['EUR', 'RUB']);
        expect(result[1].series[0].values).toEqual(['0.00', '15.50', '0.00']);
        expect(result[0].series[0].values).toEqual(['0.00', '1.00', '0.00']);
        expect(result[1].tile?.amount).toBe('15.50');
        expect(result[0].tile).toBeNull();
    });

    it('makes one series per brand', () => {
        const result = buildCurrencies(
            ['2026-12-01'],
            [row('2026-12-01', 'RUB', '3.00', 'm1'), row('2026-12-01', 'RUB', '4.00', 'm2')],
            id => (id === 'm1' ? 'Brand A' : 'Brand B'),
            [],
        );
        expect(result[0].series.map(s => s.label)).toEqual(['Brand A', 'Brand B']);
    });
});

describe('SalesDynamicsCardService', () => {
    const ctx = {} as RequestContext;
    const input = {
        counterpartyErpIds: ['c1'],
        contractErpIds: [],
        from: new Date('2026-11-01T00:00:00Z'),
        to: new Date('2026-12-01T00:00:00Z'),
        brandNames: [],
    };
    const make = (client: object, brandIds: string[] = []): SalesDynamicsCardService =>
        new SalesDynamicsCardService(
            client as never,
            { resolver: async () => (c: string) => c } as never,
            {
                findManufacturersByExactNames: async (_c: unknown, names: string[]) =>
                    brandIds.map((id, i) => ({ erpId: id, name: names[i] ?? id })),
            } as never,
        );

    it('asks nothing when no id is visible', async () => {
        const client = { getSalesTurnover: vi.fn(), getSalesDynamics: vi.fn() };
        const card = await make(client).query(ctx, { ...input, counterpartyErpIds: [] });
        expect(card.currencies).toEqual([]);
        expect(client.getSalesTurnover).not.toHaveBeenCalled();
    });

    it('reads the window in one monthly call and points the tile at the last month only', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockResolvedValue({
                rows: [],
                correctionsWithoutEffect: 0,
                unresolvedCurrencies: [],
            }),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        const card = await make(client).query(ctx, {
            ...input,
            from: new Date('2026-02-01T00:00:00Z'),
            to: new Date('2027-02-01T00:00:00Z'),
        });
        expect(card.months).toHaveLength(12);
        expect(client.getSalesTurnover).toHaveBeenCalledTimes(1);
        expect(client.getSalesTurnover.mock.calls[0][0]).toMatchObject({
            granularity: 'MONTH',
            from: new Date('2026-02-01T00:00:00Z'),
            to: new Date('2027-02-01T00:00:00Z'),
        });
        expect(client.getSalesDynamics.mock.calls[0][0]).toMatchObject({
            from: new Date('2027-01-01T00:00:00Z'),
            to: new Date('2027-02-01T00:00:00Z'),
        });
    });

    it('reads without any counterparty filter when every customer is visible', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockResolvedValue({
                rows: [],
                correctionsWithoutEffect: 0,
                unresolvedCurrencies: [],
            }),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        const card = await make(client).query(ctx, {
            ...input,
            counterpartyErpIds: [],
            allCounterparties: true,
        });
        expect(card.state).toBe('OK');
        expect(client.getSalesTurnover.mock.calls[0][0]).toMatchObject({
            dimension: 'NONE',
            counterpartyIds: [],
        });
    });

    const turnoverOk = { rows: [], correctionsWithoutEffect: 0, unresolvedCurrencies: [] };

    it('still draws the chart when only the tile call fails, and waits for analytics with a deadline', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockResolvedValue(turnoverOk),
            getSalesDynamics: vi.fn().mockRejectedValue(new OrderMetricsError('UNAVAILABLE', 'x')),
        };
        const card = await make(client).query(ctx, input);
        expect(card.state).toBe('OK');
        expect(client.getSalesTurnover.mock.calls[0][1]).toBe(10_000);
        expect(client.getSalesDynamics.mock.calls[0][1]).toBe(10_000);
    });

    it('answers UNAVAILABLE when the monthly series call fails', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockRejectedValue(new OrderMetricsError('UNAVAILABLE', 'x')),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        expect((await make(client).query(ctx, input)).state).toBe('UNAVAILABLE');
    });

    it('reads analytics once for the same scope twice in a row, but not for another scope', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockResolvedValue(turnoverOk),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        const service = make(client);
        await service.query(ctx, input);
        await service.query(ctx, { ...input, counterpartyErpIds: ['c1'] });
        expect(client.getSalesTurnover).toHaveBeenCalledTimes(1);
        await service.query(ctx, { ...input, counterpartyErpIds: ['c2'] });
        expect(client.getSalesTurnover).toHaveBeenCalledTimes(2);
    });

    it('does not keep an UNAVAILABLE answer', async () => {
        const client = {
            getSalesTurnover: vi
                .fn()
                .mockRejectedValueOnce(new OrderMetricsError('UNAVAILABLE', 'x'))
                .mockResolvedValue(turnoverOk),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        const service = make(client);
        expect((await service.query(ctx, input)).state).toBe('UNAVAILABLE');
        expect((await service.query(ctx, input)).state).toBe('OK');
    });

    it('answers TOO_LARGE, never a partial total, above the set limit', async () => {
        const client = { getSalesTurnover: vi.fn(), getSalesDynamics: vi.fn() };
        const ids = Array.from({ length: 10_001 }, (_, i) => `c${i}`);
        const card = await make(client).query(ctx, { ...input, counterpartyErpIds: ids });
        expect(card.state).toBe('TOO_LARGE');
        expect(client.getSalesTurnover).not.toHaveBeenCalled();
    });

    it('uses one counterparty set above 1000 ids and refuses a brand split there', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockResolvedValue({
                rows: [],
                correctionsWithoutEffect: 0,
                unresolvedCurrencies: [],
            }),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        const ids = Array.from({ length: 1500 }, (_, i) => `c${i}`);
        await make(client).query(ctx, { ...input, counterpartyErpIds: ids });
        expect(client.getSalesTurnover.mock.calls[0][0]).toMatchObject({
            dimension: 'COUNTERPARTY_SET',
            counterpartyIds: [],
            counterpartySets: [{ setId: 'card' }],
        });
        const split = await make(client, ['m1']).query(ctx, {
            ...input,
            counterpartyErpIds: ids,
            brandNames: ['A'],
        });
        expect(split.state).toBe('TOO_LARGE');
    });

    it('splits by brand with the brand dimension but keeps the tile on the document total', async () => {
        const client = {
            getSalesTurnover: vi.fn().mockResolvedValue({
                rows: [],
                correctionsWithoutEffect: 0,
                unresolvedCurrencies: [],
            }),
            getSalesDynamics: vi.fn().mockResolvedValue({ rows: [], unresolvedCurrencies: [] }),
        };
        const card = await make(client, ['m1']).query(ctx, { ...input, brandNames: ['A'] });
        expect(card.lineBasis).toBe(true);
        expect(client.getSalesTurnover.mock.calls[0][0]).toMatchObject({
            dimension: 'MANUFACTURER',
            manufacturerIds: ['m1'],
        });
        expect(client.getSalesDynamics.mock.calls[0][0]).toMatchObject({
            dimension: 'NONE',
            manufacturerIds: [],
        });
    });

    it('answers an empty card when brand names were given and none resolves, never an unfiltered read', async () => {
        const client = { getSalesTurnover: vi.fn(), getSalesDynamics: vi.fn() };
        const card = await make(client, []).query(ctx, { ...input, brandNames: ['Unknown'] });
        expect(card.currencies).toEqual([]);
        expect(client.getSalesTurnover).not.toHaveBeenCalled();
    });

    it('maps an unreachable service to UNAVAILABLE and a missing key to NOT_CONFIGURED', async () => {
        const down = {
            getSalesTurnover: vi.fn().mockRejectedValue(new OrderMetricsError('UNAVAILABLE', 'x')),
            getSalesDynamics: vi.fn().mockRejectedValue(new OrderMetricsError('UNAVAILABLE', 'x')),
        };
        expect((await make(down).query(ctx, input)).state).toBe('UNAVAILABLE');
        const off = {
            getSalesTurnover: vi
                .fn()
                .mockRejectedValue(new OrderMetricsError('NOT_CONFIGURED', 'x')),
            getSalesDynamics: vi
                .fn()
                .mockRejectedValue(new OrderMetricsError('NOT_CONFIGURED', 'x')),
        };
        expect((await make(off).query(ctx, input)).state).toBe('NOT_CONFIGURED');
    });

    it('refuses a window that is not whole months', async () => {
        await expect(
            make({}).query(ctx, { ...input, from: new Date('2026-11-05T00:00:00Z') }),
        ).rejects.toThrow('whole calendar months');
    });
});
