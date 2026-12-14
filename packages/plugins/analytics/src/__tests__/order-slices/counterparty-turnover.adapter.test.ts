import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { CounterpartyTurnoverPort } from '@mivend/plugin-counterparty';

import { CounterpartyTurnoverAdapter } from '../../order-slices/counterparty-turnover.adapter';

const ctx = {} as RequestContext;
const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const request = (patch = {}) => ({
    customerErpIds: ['c1', 'c2'],
    from: day('2028-01-01'),
    to: day('2029-07-01'),
    manufacturerId: 'm1',
    productCategoryId: null,
    ...patch,
});
const rows = (...amounts: Array<[string, string]>) => ({
    state: 'OK',
    rows: amounts.map(([currency, productAmount]) => ({ currency, productAmount })),
});

function setup(visible: string[] | null, ...answers: object[]) {
    const query = vi.fn(async (_ctx: unknown, _input: unknown) => answers.shift() ?? rows());
    const port = new CounterpartyTurnoverPort();
    const getGrossProfit = vi.fn(async (_input: unknown) => [
        { currency: '643', revenueNet: '2.25' },
    ]);
    const adapter = new CounterpartyTurnoverAdapter(
        { query, visibleScope: async () => ({ visible: visible && new Set(visible) }) } as never,
        port,
        { getGrossProfit } as never,
        { groups: async () => [['o1'], ['o2']] } as never,
        { resolver: async () => (code: string) => (code === '643' ? 'RUB' : code) } as never,
    );
    adapter.onApplicationBootstrap();
    return { port, query, getGrossProfit };
}

describe('turnover of named counterparties', () => {
    it('adds the yearly parts per currency and never mixes currencies', async () => {
        const { port, query } = setup(
            null,
            rows(['RUB', '10.50'], ['USD', '1.00']),
            rows(['RUB', '0.50']),
        );

        expect(await port.turnover(ctx, request())).toEqual([
            { currency: 'RUB', amount: '11.00' },
            { currency: 'USD', amount: '1.00' },
        ]);
        expect(query).toHaveBeenCalledTimes(2);
        expect(query.mock.calls[0][1]).toMatchObject({
            basis: 'SALES',
            slices: [{ customerIds: ['c1', 'c2'], condition: { manufacturerIds: ['m1'] } }],
        });
    });

    it('gives no figure when any part fails', async () => {
        const { port } = setup(null, rows(['RUB', '10.00']), { state: 'UNAVAILABLE', rows: [] });

        expect(await port.turnover(ctx, request())).toBeNull();
    });

    it('gives no figure when a counterparty is outside the report scope', async () => {
        const { port, query } = setup(['c1']);

        expect(await port.turnover(ctx, request())).toBeNull();
        expect(query).not.toHaveBeenCalled();
    });

    it('counts every customer only for a viewer who sees them all', async () => {
        const all = request({ customerErpIds: null, to: day('2028-02-01') });
        const { port, query, getGrossProfit } = setup(null);

        expect(await port.turnover(ctx, all)).toEqual([{ currency: 'RUB', amount: '4.50' }]);
        expect(query).not.toHaveBeenCalled();
        expect(getGrossProfit.mock.calls[0][0]).toMatchObject({
            counterpartyIds: [],
            manufacturerIds: ['m1'],
            dimension: 'NONE',
        });

        const scoped = setup(['c1']);
        expect(await scoped.port.turnover(ctx, all)).toBeNull();
        expect(scoped.getGrossProfit).not.toHaveBeenCalled();
    });

    it('is null without a connected source', async () => {
        expect(await new CounterpartyTurnoverPort().turnover(ctx, request())).toBeNull();
    });
});
