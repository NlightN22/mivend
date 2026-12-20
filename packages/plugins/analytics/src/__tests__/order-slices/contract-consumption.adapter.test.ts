import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import {
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
    type ConsumptionRequest,
} from '@mivend/plugin-counterparty';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { ContractConsumptionAdapter } from '../../order-slices/contract-consumption.adapter';
import type { OrderSlicesRequest, SliceTurnoverRow } from '../../order-slices/order-slices.types';

const ctx = {} as RequestContext;
const request = (key: string, patch = {}): ConsumptionRequest => ({
    key,
    counterpartyErpId: 'c1',
    contractErpId: 'k1',
    organizationId: 'org-1',
    from: '2026-01-01',
    to: '2026-12-31',
    manufacturerId: null,
    productCategoryId: null,
    ...patch,
});
const row = (sliceId: string, contractId: string, quantity: string): SliceTurnoverRow => ({
    sliceId,
    periodStart: null,
    currency: 'RUB',
    orderCount: null,
    productQuantity: quantity,
    productAmount: '1.00',
    linesWithoutAmount: 0,
    contractId,
});

function setup(rows: SliceTurnoverRow[] | Error): {
    adapter: ContractConsumptionAdapter;
    call: ReturnType<typeof vi.fn<(r: OrderSlicesRequest) => Promise<SliceTurnoverRow[]>>>;
    port: ContractConsumptionPort;
} {
    const call = vi.fn(async (_r: OrderSlicesRequest) => {
        if (rows instanceof Error) throw rows;
        return rows;
    });
    const port = new ContractConsumptionPort();
    const adapter = new ContractConsumptionAdapter(
        { getOrderTurnoverBySlices: call } as never,
        { resolver: async () => (v: string) => v } as never,
        { read: async () => new Map() } as never,
        port,
    );
    return { adapter, call, port };
}

describe('contract consumption adapter', () => {
    it('asks sales by contract: basis SALES, contract ids, one slice per request, exclusive end day', async () => {
        const { adapter, call } = setup([]);
        await adapter.fetch(ctx, [
            request('a', { manufacturerId: 'b1' }),
            request('b', { contractErpId: 'k2', productCategoryId: 'cat1', to: '2026-06-30' }),
        ]);
        const asked = call.mock.calls[0][0];
        expect(asked).toMatchObject({
            basis: 'SALES',
            granularity: 'NONE',
            organizationIds: ['org-1'],
            contractIds: ['k1', 'k2'],
            from: new Date('2026-01-01T00:00:00Z'),
            to: new Date('2027-01-01T00:00:00Z'),
        });
        expect(asked.slices).toEqual([
            {
                sliceId: 'a',
                customerIds: ['c1'],
                condition: { manufacturerIds: ['b1'] },
                validFrom: new Date('2026-01-01T00:00:00Z'),
                validTo: new Date('2027-01-01T00:00:00Z'),
            },
            {
                sliceId: 'b',
                customerIds: ['c1'],
                condition: { productCategoryIds: ['cat1'] },
                validFrom: new Date('2026-01-01T00:00:00Z'),
                validTo: new Date('2026-07-01T00:00:00Z'),
            },
        ]);
    });

    it('keeps only the rows of the asked contract of each slice', async () => {
        const { adapter } = setup([
            row('a', 'k1', '4.000'),
            row('a', 'k9', '99.000'),
            row('a', '', '7.000'),
            row('b', 'k2', '2.000'),
        ]);
        const out = await adapter.fetch(ctx, [request('a'), request('b', { contractErpId: 'k2' })]);
        expect(out.get('a')).toEqual([{ currency: 'RUB', quantity: '4.000', amount: '1.00' }]);
        expect(out.get('b')).toEqual([{ currency: 'RUB', quantity: '2.000', amount: '1.00' }]);
    });

    it('splits more than 40 requests into several calls', async () => {
        const { adapter, call } = setup([]);
        await adapter.fetch(
            ctx,
            Array.from({ length: 41 }, (_, i) => request(`s${i}`)),
        );
        expect(call).toHaveBeenCalledTimes(2);
        expect(call.mock.calls[1][0].slices).toHaveLength(1);
    });

    it('refuses more requests than the bounded number of calls', async () => {
        const { adapter, call } = setup([]);
        await expect(
            adapter.fetch(
                ctx,
                Array.from({ length: 161 }, (_, i) => request(`s${i}`)),
            ),
        ).rejects.toThrow();
        expect(call).not.toHaveBeenCalled();
    });

    it.each(['UNAVAILABLE', 'TIMEOUT', 'TOO_LARGE', 'NOT_CONFIGURED'] as const)(
        'turns an analytics %s into the explicit unavailable error',
        async kind => {
            const { adapter } = setup(new OrderMetricsError(kind, 'boom'));
            await expect(adapter.fetch(ctx, [request('a')])).rejects.toBeInstanceOf(
                ContractConsumptionUnavailableError,
            );
        },
    );

    it('registers itself in the port on bootstrap', async () => {
        const { adapter, port } = setup([row('a', 'k1', '1.000')]);
        adapter.onApplicationBootstrap();
        const out = await port.fetch(ctx, [request('a')]);
        expect(out.get('a')).toHaveLength(1);
    });
});
