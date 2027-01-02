import { describe, expect, it, vi, type Mock } from 'vitest';

import { KpiFactSourceService } from '../../kpi-fact-source.service';

const filters = {
    manufacturerIds: [],
    organizationIds: [],
    groupFilters: [],
    lineMode: false,
    productRules: null,
};
const period = { from: new Date('2027-01-01T00:00:00Z'), to: new Date('2027-02-01T00:00:00Z') };

// One set of documents, answered whole or cut by day, as the analytics service does.
function make(): {
    source: KpiFactSourceService;
    query: Mock<(ctx: unknown, input: { granularity: string }) => Promise<unknown>>;
} {
    const documents = [
        { day: '2027-01-02', amount: '100.00' },
        { day: '2027-01-02', amount: '20.50' },
        { day: '2027-01-09', amount: '-30.25' },
    ];
    const query = vi.fn(async (_ctx: unknown, input: { granularity: string }) => {
        const byDay = input.granularity === 'DAY';
        const rows = byDay
            ? [...new Set(documents.map(d => d.day))].map(day => ({
                  periodStart: new Date(`${day}T12:00:00Z`),
                  dimensionId: 'm1',
                  currency: 'RUB',
                  turnover: documents
                      .filter(d => d.day === day)
                      .reduce((sum, d) => sum + Number(d.amount), 0)
                      .toFixed(2),
                  productAmount: '0',
              }))
            : [
                  {
                      periodStart: null,
                      dimensionId: 'm1',
                      currency: 'RUB',
                      turnover: documents.reduce((sum, d) => sum + Number(d.amount), 0).toFixed(2),
                      productAmount: '0',
                  },
              ];
        return { state: 'OK', rows, limitedToVisibleCustomers: false };
    });
    return {
        source: new KpiFactSourceService({ query } as never, {} as never, {} as never),
        query,
    };
}

describe('KpiFactSourceService.fetchDaily', () => {
    it('adds up to the figure fetch returns for the same filter', async () => {
        const { source } = make();
        const month = await source.fetch({} as never, 'orders', 'manager', period, filters);
        const daily = await source.fetchDaily({} as never, 'orders', 'manager', period, filters);
        const total = [...(daily?.days.get('m1')?.values() ?? [])].reduce((a, b) => a + b, 0);
        expect(total).toBe(month?.values.get('m1'));
        expect(daily?.days.get('m1')?.get('2027-01-02')).toBe(12050);
    });

    it('passes the same filter with the day granularity only', async () => {
        const { source, query } = make();
        await source.fetch({} as never, 'orders', 'manager', period, filters);
        await source.fetchDaily({} as never, 'orders', 'manager', period, filters);
        const [whole, day] = query.mock.calls.map(c => c[1] as Record<string, unknown>);
        expect({ ...day, granularity: 'NONE' }).toEqual(whole);
        expect(day.granularity).toBe('DAY');
    });

    it('is null when the analytics service does not answer', async () => {
        const source = new KpiFactSourceService(
            { query: async () => ({ state: 'UNAVAILABLE', rows: [] }) } as never,
            {} as never,
            {} as never,
        );
        expect(
            await source.fetchDaily({} as never, 'orders', 'manager', period, filters),
        ).toBeNull();
    });
});
