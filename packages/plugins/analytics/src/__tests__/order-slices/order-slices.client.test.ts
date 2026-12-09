import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { OrderSlicesClient } from '../../order-slices/order-slices.client';
import { startEchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';
import type { EchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';

let server: EchoOrderMetricsServer;
let dir: string;
let client: OrderSlicesClient;

beforeAll(async () => {
    server = await startEchoOrderMetricsServer('test-key');
    dir = await mkdtemp(join(tmpdir(), 'slices-key-'));
    await writeFile(join(dir, 'key'), 'test-key');
    client = new OrderSlicesClient({
        orderMetricsAddress: server.address,
        orderMetricsKeyFile: join(dir, 'key'),
        orderMetricsInsecure: true,
    });
});

afterAll(async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
});

describe('order slices client over gRPC', () => {
    it('sends customer groups, categories and property filters, leaving unset bounds absent', async () => {
        const [row] = await client.getOrderTurnoverBySlices({
            from: new Date('2026-12-01T00:00:00Z'),
            to: new Date('2027-01-01T00:00:00Z'),
            granularity: 'NONE',
            timeZone: '',
            organizationIds: [],
            slices: [
                {
                    sliceId: 's1',
                    customerIds: ['c1'],
                    customerGroupIds: ['g1'],
                    counterpartyAnyManagerIds: ['m1'],
                    condition: {
                        productCategoryIds: ['cat1'],
                        propertyFilters: [
                            { propertyId: 'x', min: 0 },
                            { propertyId: 'x', valueIds: ['v'], andWithSameProperty: true },
                        ],
                    },
                },
            ],
        });
        const asked = JSON.parse(row.currency);
        expect(asked.customerIds).toEqual(['c1']);
        expect(asked.customerGroupIds).toEqual(['g1']);
        expect(asked.condition.productCategoryIds).toEqual(['cat1']);
        expect(asked.counterpartyAnyManagerIds).toEqual(['m1']);
        const [filter, flagged] = asked.condition.propertyFilters;
        expect(flagged.andWithSameProperty).toBe(true);
        expect(filter).toMatchObject({ propertyId: 'x', min: 0 });
        expect(filter).not.toHaveProperty('max');
        expect(filter).not.toHaveProperty('boolValue');
        expect(row.orderCount).toBeNull();
    });

    it('sends include and exclude conditions and the sales basis, orders by default', async () => {
        const request = {
            from: new Date('2026-12-01T00:00:00Z'),
            to: new Date('2027-01-01T00:00:00Z'),
            granularity: 'NONE' as const,
            timeZone: '',
            organizationIds: [],
            slices: [
                {
                    sliceId: 's1',
                    customerIds: ['c1'],
                    includeConditions: [{ manufacturerIds: ['m1'] }, { productIds: ['p1'] }],
                    excludeConditions: [{ productCategoryIds: ['cat1'] }],
                },
            ],
        };
        const [sales] = await client.getOrderTurnoverBySlices({ ...request, basis: 'SALES' });
        const asked = JSON.parse(sales.currency);
        expect(asked.basis).toBe('ORDER_SLICE_BASIS_SALES');
        expect(
            asked.includeConditions.map((c: { manufacturerIds: string[] }) => c.manufacturerIds),
        ).toEqual([['m1'], []]);
        expect(asked.excludeConditions[0].productCategoryIds).toEqual(['cat1']);
        const [orders] = await client.getOrderTurnoverBySlices(request);
        expect(JSON.parse(orders.currency).basis).toBe('ORDER_SLICE_BASIS_ORDERS');
    });

    it('sends contract ids with the contract split for sales, and not otherwise', async () => {
        const request = {
            basis: 'SALES' as const,
            from: new Date('2026-12-01T00:00:00Z'),
            to: new Date('2027-01-01T00:00:00Z'),
            granularity: 'NONE' as const,
            timeZone: '',
            organizationIds: ['org-1'],
            slices: [{ sliceId: 's1', customerIds: ['c1'] }],
        };
        const [split] = await client.getOrderTurnoverBySlices({
            ...request,
            contractIds: ['k1', 'k2'],
        });
        const asked = JSON.parse(split.currency);
        expect(asked).toMatchObject({
            basis: 'ORDER_SLICE_BASIS_SALES',
            contractIds: ['k1', 'k2'],
            split: 'SLICE_SPLIT_CONTRACT',
        });
        expect(split.contractId).toBe('');
        const [plain] = await client.getOrderTurnoverBySlices(request);
        expect(JSON.parse(plain.currency).split).toBe('SLICE_SPLIT_UNSPECIFIED');
        expect(plain).not.toHaveProperty('contractId');
    });
});
