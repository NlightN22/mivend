import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { SalesConcentrationService } from '../../sales-concentration/sales-concentration.service';
import { resolveThresholds } from '../../sales-concentration/sales-concentration-settings';

const ctx = {} as RequestContext;
const input = {
    counterpartyErpIds: ['c1', 'c2'],
    allCounterparties: false,
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2027-01-01T00:00:00Z'),
};

const result = {
    rows: [
        {
            dimensionId: 'c1',
            currency: '643',
            rank: 1,
            amount: '90.00',
            share: '90.00',
            cumulativeShare: '90.00',
            abcClass: 'A',
        },
        {
            dimensionId: 'c9',
            currency: '643',
            rank: 2,
            amount: '10.00',
            share: '10.00',
            cumulativeShare: '100.00',
            abcClass: 'C',
        },
        {
            dimensionId: 'c2',
            currency: '978',
            rank: 1,
            amount: '5.00',
            share: '100.00',
            cumulativeShare: '100.00',
            abcClass: 'A',
        },
    ],
    classes: [
        { currency: '643', abcClass: 'A', count: 1, amount: '90.00', share: '90.00' },
        { currency: '978', abcClass: 'A', count: 1, amount: '5.00', share: '100.00' },
    ],
    totals: [
        { currency: '643', amount: '100.00', rankedCount: 7, notPositiveCount: 1 },
        { currency: '978', amount: '5.00', rankedCount: 1, notPositiveCount: 0 },
    ],
    unresolvedCurrencies: [],
};

const make = (
    client: object,
    fields: Record<string, number | null> = {},
): SalesConcentrationService =>
    new SalesConcentrationService(
        client as never,
        { resolver: async () => (c: string) => ({ '643': 'RUB', '978': 'EUR' })[c] ?? c } as never,
        {
            findVisiblePage: async (_c: unknown, o: { erpIds: string[] }) => ({
                items: o.erpIds
                    .filter(id => id !== 'c9')
                    .map((id, i) => ({
                        id: i + 1,
                        erpId: id,
                        shortName: `Name ${id}`,
                        legalName: 'L',
                    })),
                totalItems: 0,
            }),
        } as never,
        { getSettings: async () => ({ customFields: fields }) } as never,
    );

describe('SalesConcentrationService', () => {
    it('asks nothing when no counterparty is visible, and still reports the thresholds', async () => {
        const client = { getSalesConcentration: vi.fn() };
        const card = await make(client).query(ctx, { ...input, counterpartyErpIds: [] });
        expect(card).toMatchObject({
            state: 'OK',
            currencies: [],
            classAPercent: 80,
            classBPercent: 15,
        });
        expect(client.getSalesConcentration).not.toHaveBeenCalled();
    });

    it('ranks each currency on its own, names only visible counterparties and flags a cut list', async () => {
        const client = { getSalesConcentration: vi.fn().mockResolvedValue(result) };
        const card = await make(client).query(ctx, input);
        expect(card.currencies.map(c => c.currency)).toEqual(['RUB', 'EUR']);
        const [rub, eur] = card.currencies;
        expect(rub.cut).toBe(true);
        expect(eur.cut).toBe(false);
        expect(rub.rows.map(r => r.name)).toEqual(['Name c1', null]);
        expect(rub.rows[1].counterpartyId).toBeNull();
        expect(rub.rows).toHaveLength(2);
        expect(eur.rows).toHaveLength(1);
        expect(rub.notPositiveCount).toBe(1);
        expect(card.rowLimit).toBe(100);
    });

    it('passes the configured thresholds and the row limit on, and reports them', async () => {
        const client = { getSalesConcentration: vi.fn().mockResolvedValue(result) };
        const card = await make(client, {
            concentrationClassAPercent: 70,
            concentrationClassBPercent: 20,
        }).query(ctx, input);
        expect(client.getSalesConcentration.mock.calls[0][0]).toMatchObject({
            classAPercent: 70,
            classBPercent: 20,
            limit: 100,
            query: {
                dimension: 'COUNTERPARTY',
                counterpartyIds: ['c1', 'c2'],
                granularity: 'NONE',
            },
        });
        expect(client.getSalesConcentration.mock.calls[0][1]).toBe(10_000);
        expect(card).toMatchObject({ classAPercent: 70, classBPercent: 20 });
    });

    it('reads without a counterparty filter when everything is visible', async () => {
        const client = { getSalesConcentration: vi.fn().mockResolvedValue(result) };
        await make(client).query(ctx, {
            ...input,
            counterpartyErpIds: [],
            allCounterparties: true,
        });
        expect(client.getSalesConcentration.mock.calls[0][0].query).toMatchObject({
            dimension: 'COUNTERPARTY',
            counterpartyIds: [],
        });
    });

    it('ranks one counterparty per set when the scope exceeds the id filter limit', async () => {
        const client = { getSalesConcentration: vi.fn().mockResolvedValue(result) };
        const ids = Array.from({ length: 1500 }, (_, i) => `c${i}`);
        await make(client).query(ctx, { ...input, counterpartyErpIds: ids });
        const query = client.getSalesConcentration.mock.calls[0][0].query;
        expect(query.dimension).toBe('COUNTERPARTY_SET');
        expect(query.counterpartySets).toHaveLength(1500);
        expect(query.counterpartyIds).toEqual([]);
    });

    it('answers TOO_LARGE above the set limit without calling analytics', async () => {
        const client = { getSalesConcentration: vi.fn() };
        const ids = Array.from({ length: 10_001 }, (_, i) => `c${i}`);
        const card = await make(client).query(ctx, { ...input, counterpartyErpIds: ids });
        expect(card.state).toBe('TOO_LARGE');
        expect(client.getSalesConcentration).not.toHaveBeenCalled();
    });

    it('answers a named UNAVAILABLE state on a timeout and does not cache it', async () => {
        const client = {
            getSalesConcentration: vi
                .fn()
                .mockRejectedValueOnce(new OrderMetricsError('TIMEOUT', 'slow'))
                .mockResolvedValue(result),
        };
        const service = make(client);
        expect((await service.query(ctx, input)).state).toBe('UNAVAILABLE');
        expect((await service.query(ctx, input)).state).toBe('OK');
        expect(client.getSalesConcentration).toHaveBeenCalledTimes(2);
    });

    it('answers NOT_CONFIGURED and rejects an empty period', async () => {
        const client = {
            getSalesConcentration: vi
                .fn()
                .mockRejectedValue(new OrderMetricsError('NOT_CONFIGURED', 'x')),
        };
        expect((await make(client).query(ctx, input)).state).toBe('NOT_CONFIGURED');
        await expect(make(client).query(ctx, { ...input, to: input.from })).rejects.toThrow();
    });

    it('shares one call between identical reads and keys the cache by scope and thresholds', async () => {
        const client = { getSalesConcentration: vi.fn().mockResolvedValue(result) };
        const service = make(client);
        await Promise.all([service.query(ctx, input), service.query(ctx, input)]);
        expect(client.getSalesConcentration).toHaveBeenCalledTimes(1);
        await service.query(ctx, { ...input, counterpartyErpIds: ['c1'] });
        expect(client.getSalesConcentration).toHaveBeenCalledTimes(2);
    });
});

describe('resolveThresholds', () => {
    it('defaults to 80/15 and falls back when the pair is inconsistent', () => {
        expect(resolveThresholds()).toEqual({ classAPercent: 80, classBPercent: 15 });
        expect(
            resolveThresholds({ concentrationClassAPercent: 60, concentrationClassBPercent: 30 }),
        ).toEqual({
            classAPercent: 60,
            classBPercent: 30,
        });
        expect(
            resolveThresholds({ concentrationClassAPercent: 90, concentrationClassBPercent: 30 }),
        ).toEqual({
            classAPercent: 80,
            classBPercent: 15,
        });
    });
});
