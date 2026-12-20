import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import {
    discountCost,
    minorToDecimal,
    resultLines,
    resultsWindow,
} from '../../marketing-activity-results';
import { MarketingActivityResultsService } from '../../marketing-activity-results.service';

const ctx = { channel: { defaultCurrencyCode: 'RUB' } } as RequestContext;
const day = (value: string): Date => new Date(`${value}T00:00:00Z`);

describe('results window', () => {
    it('counts completed days of a running activity against as many days before it', () => {
        expect(resultsWindow(day('2030-03-01'), day('2030-03-31'), day('2030-03-11'))).toEqual({
            from: day('2030-03-01'),
            to: day('2030-03-11'),
            previousFrom: day('2030-02-19'),
            previousTo: day('2030-03-01'),
        });
    });

    it('takes the whole period once it is over and nothing before the first day is over', () => {
        expect(resultsWindow(day('2030-03-01'), day('2030-03-31'), day('2030-06-01'))?.to).toEqual(
            day('2030-04-01'),
        );
        expect(resultsWindow(day('2030-03-01'), day('2030-03-31'), day('2030-03-01'))).toBeNull();
    });
});

describe('results lines', () => {
    it('estimates the cost from sales net of the discount', () => {
        expect(discountCost('900.00', 10)).toBe('100.00');
        expect(discountCost('-90.00', 10)).toBe('-10.00');
        expect(discountCost('900.00', 100)).toBeNull();
    });

    it('keeps currencies apart and reads a missing one as no sales in that period', () => {
        expect(
            resultLines(
                [{ currency: 'RUB', amount: '900.00' }],
                [{ currency: 'USD', amount: '5.00' }],
                null,
            ),
        ).toEqual([
            { currency: 'RUB', sales: '900.00', previousSales: '0.00', discountCost: null },
            { currency: 'USD', sales: '0.00', previousSales: '5.00', discountCost: null },
        ]);
    });
});

function setup(
    activity: Record<string, unknown> = {},
    figures: Array<Array<{ currency: string; amount: string }> | null> = [],
    erpIds: Array<string | null> = ['e1'],
) {
    const found = {
        applied: true,
        scope: 'customers',
        counterpartyIds: ['1'],
        facetCode: 'manufacturer',
        productGroup: 'm1',
        percent: 10,
        periodFrom: day('2020-03-01'),
        periodTo: day('2020-03-31'),
        ...activity,
    };
    const turnover = vi.fn(async (_ctx: unknown, _request: unknown) =>
        figures.length ? figures.shift()! : [{ currency: 'RUB', amount: '900.00' }],
    );
    const service = new MarketingActivityResultsService(
        {
            getRepository: () => ({ find: async () => erpIds.map((erpId, id) => ({ id, erpId })) }),
        } as never,
        { findOne: async () => found } as never,
        { turnover } as never,
    );
    return { results: () => service.results(ctx, '5', []), turnover };
}

describe('marketing activity results', () => {
    it('reads the participants and the product group for both periods', async () => {
        const { results, turnover } = setup();

        expect(await results()).toMatchObject({
            state: 'ok',
            periodTo: day('2020-03-31'),
            previousTo: day('2020-02-29'),
            lines: [{ sales: '900.00', previousSales: '900.00', discountCost: '100.00' }],
        });
        expect(turnover.mock.calls[0][1]).toMatchObject({
            customerErpIds: ['e1'],
            manufacturerId: 'm1',
        });
    });

    it('gives no figures, never zeros, when a read fails or a participant has no ERP id', async () => {
        const failed = setup({}, [[{ currency: 'RUB', amount: '1.00' }], null]);
        expect(await failed.results()).toMatchObject({ state: 'unavailable', lines: [] });

        const unknown = setup({}, [], [null]);
        expect(await unknown.results()).toMatchObject({ state: 'unavailable', lines: [] });
        expect(unknown.turnover).not.toHaveBeenCalled();
    });

    it('asks every customer for a company-wide activity, and not at all without a product group', async () => {
        const all = setup({ scope: 'all', counterpartyIds: null });
        await all.results();
        expect(all.turnover.mock.calls[0][1]).toMatchObject({ customerErpIds: null });

        const vague = setup({ scope: 'all', facetCode: 'colour' });
        expect(await vague.results()).toMatchObject({ state: 'unavailable', allProducts: true });
        expect(vague.turnover).not.toHaveBeenCalled();
    });

    it('carries the sales target as a decimal in the channel currency, null when there is none', async () => {
        expect(await setup({ targetSales: 250_050 }).results()).toMatchObject({
            targetSales: '2500.50',
            targetCurrency: 'RUB',
        });
        expect(await setup({ targetSales: null }).results()).toMatchObject({ targetSales: null });
        expect(minorToDecimal(5)).toBe('0.05');
        expect(minorToDecimal(0)).toBe('0.00');
    });

    it('has no results for a discount that was not granted', async () => {
        const { results, turnover } = setup({ applied: false });

        expect(await results()).toMatchObject({ state: 'not-approved', lines: [] });
        expect(turnover).not.toHaveBeenCalled();
    });
});
