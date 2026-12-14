import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { RebateFactPort } from '@mivend/plugin-rebate';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { RebateTurnoverAdapter } from '../../order-slices/rebate-turnover.adapter';
import type { OrderSlicesRequest, SliceTurnoverRow } from '../../order-slices/order-slices.types';

const ctx = {} as RequestContext;
const link = (erpId: string, validFrom: string, validTo: string | null) => ({
    counterpartyId: 1,
    erpId,
    validFrom,
    validTo,
});
const row = (currency: string, amount: string): SliceTurnoverRow => ({
    sliceId: '0',
    periodStart: null,
    currency,
    orderCount: null,
    productQuantity: '1',
    productAmount: amount,
    linesWithoutAmount: 0,
});

function setup(links: unknown[], answer: SliceTurnoverRow[] | Error) {
    const query = vi.fn(async (sql: string) =>
        sql.includes('partner_counterparty') ? links : [{ organizationId: 'org-1' }],
    );
    const connection = { getRepository: () => ({ query }) };
    const call = vi.fn(async (_r: OrderSlicesRequest) => {
        if (answer instanceof Error) throw answer;
        return answer;
    });
    const currencies = { resolver: async () => (v: string) => v };
    const port = new RebateFactPort();
    const adapter = new RebateTurnoverAdapter(
        connection as never,
        { getOrderTurnoverBySlices: call } as never,
        currencies as never,
        port,
    );
    return { adapter, call, port };
}

describe('RebateTurnoverAdapter', () => {
    it('registers itself on the port', async () => {
        const { adapter, port } = setup([], []);
        adapter.onApplicationBootstrap();
        const owner = { kind: 'agreement' as const, uuid: 'a' };
        expect(await port.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31', owner)).toEqual({
            amount: 0,
            dataDate: expect.any(Date),
        });
    });

    it('counts a counterparty only for the dates it belonged to the partner', async () => {
        const { adapter, call } = setup(
            [link('c1', '2026-12-01', '2027-01-15'), link('c2', '2027-01-16', null)],
            [row('RUB', '10.50')],
        );
        await adapter.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31');
        const slices = call.mock.calls[0][0].slices;
        expect(slices.map(s => s.customerIds[0])).toEqual(['c1', 'c2']);
        expect(slices[0].validFrom?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
        expect(slices[0].validTo?.toISOString()).toBe('2027-01-16T00:00:00.000Z');
        expect(slices[1].validFrom?.toISOString()).toBe('2027-01-16T00:00:00.000Z');
        expect(slices[1].validTo?.toISOString()).toBe('2027-02-01T00:00:00.000Z');
        expect(call.mock.calls[0][0]).toMatchObject({ basis: 'SALES', organizationIds: ['org-1'] });
    });

    it('sums minor units of the agreement currency only', async () => {
        const { adapter } = setup(
            [link('c1', '2026-01-01', null)],
            [row('RUB', '10.50'), row('RUB', '0.07'), row('USD', '99')],
        );
        const result = await adapter.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31');
        expect(result?.amount).toBe(1057);
    });

    it('answers unknown, never zero, when analytics fails', async () => {
        const { adapter } = setup(
            [link('c1', '2026-01-01', null)],
            new OrderMetricsError('UNAVAILABLE', 'down'),
        );
        expect(await adapter.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31')).toBeNull();
    });

    it('answers unknown when the partner has more counterparties than one read may take', async () => {
        const many = Array.from({ length: 1001 }, (_, i) => link(`c${i}`, '2026-01-01', null));
        const { adapter, call } = setup(many, []);
        expect(await adapter.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31')).toBeNull();
        expect(call).not.toHaveBeenCalled();
    });

    it('counts only the counterparties and lines of the agreement scope', async () => {
        const two = [
            { ...link('c1', '2026-01-01', null), counterpartyId: 1 },
            { ...link('c2', '2026-01-01', null), counterpartyId: 2 },
        ];
        const { adapter, call } = setup(two, [row('RUB', '5')]);
        await adapter.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31', {
            counterpartyIds: [2],
            include: [{ manufacturerIds: ['m1'] }],
            exclude: [{ productIds: ['x'] }],
        });
        expect(call.mock.calls[0][0].slices).toHaveLength(1);
        expect(call.mock.calls[0][0].slices[0]).toMatchObject({
            customerIds: ['c2'],
            includeConditions: [{ manufacturerIds: ['m1'] }],
            excludeConditions: [{ productIds: ['x'] }],
        });
    });

    it('asks nothing when no counterparty of the partner is in the scope', async () => {
        const { adapter, call } = setup([link('c1', '2026-01-01', null)], []);
        const filter = { counterpartyIds: [], include: [], exclude: [] };
        const result = await adapter.turnover(ctx, 'p', 'RUB', '2027-01-01', '2027-01-31', filter);
        expect(result?.amount).toBe(0);
        expect(call).not.toHaveBeenCalled();
    });
});
