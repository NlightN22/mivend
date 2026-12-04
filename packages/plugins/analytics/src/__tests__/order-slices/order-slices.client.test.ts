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
                    condition: {
                        productCategoryIds: ['cat1'],
                        propertyFilters: [{ propertyId: 'x', min: 0 }],
                    },
                },
            ],
        });
        const asked = JSON.parse(row.currency);
        expect(asked.customerIds).toEqual(['c1']);
        expect(asked.customerGroupIds).toEqual(['g1']);
        expect(asked.condition.productCategoryIds).toEqual(['cat1']);
        const [filter] = asked.condition.propertyFilters;
        expect(filter).toMatchObject({ propertyId: 'x', min: 0 });
        expect(filter).not.toHaveProperty('max');
        expect(filter).not.toHaveProperty('boolValue');
        expect(row.orderCount).toBeNull();
    });
});
