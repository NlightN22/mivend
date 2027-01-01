import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../../order-analytics/order-metrics.proto';
import { ORDER_SLICES_PROTO } from '../../order-slices/order-slices.proto';
import { SALES_METRICS_PROTO } from '../../sales-analytics/sales-metrics.proto';
import { OrderFrequencyClient, loadService } from '../../order-frequency/order-frequency.client';
import { ORDER_FREQUENCY_PROTO } from '../../order-frequency/order-frequency.proto';

let server: grpc.Server | undefined;
afterEach(() => server?.forceShutdown());

async function start(asked: object[]): Promise<string> {
    const root = new protobuf.Root();
    for (const t of [
        TIMESTAMP_PROTO,
        ORDER_METRICS_PROTO,
        ORDER_SLICES_PROTO,
        SALES_METRICS_PROTO,
        ORDER_FREQUENCY_PROTO,
    ])
        protobuf.parse(t, root);
    const loaded = grpc.loadPackageDefinition(
        protoLoader.fromJSON(root.toJSON(), { longs: String, enums: String, defaults: true }),
    ) as unknown as { analytics: { v1: { OrderFrequencyService: grpc.ServiceClientConstructor } } };
    server = new grpc.Server();
    server.addService(loaded.analytics.v1.OrderFrequencyService.service, {
        GetOrderFrequency: (
            call: grpc.ServerUnaryCall<object, unknown>,
            cb: grpc.sendUnaryData<object>,
        ) => {
            if (call.metadata.get('authorization')[0] !== 'Bearer k') {
                cb({ code: grpc.status.UNAUTHENTICATED, name: 'U', message: '' });
                return;
            }
            asked.push(call.request);
            cb(null, {
                rows: [
                    {
                        dimensionId: 'c1',
                        currency: '643',
                        orderCount: '1',
                        amount: '10.00',
                        averageCheck: '10.00',
                        medianIntervalDays: '',
                        intervalCount: '0',
                    },
                ],
            });
        },
    });
    const port = await new Promise<number>((resolve, reject) =>
        server!.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (e, p) =>
            e ? reject(e) : resolve(p),
        ),
    );
    return `127.0.0.1:${port}`;
}

describe('OrderFrequencyClient against a fake analytics service', () => {
    it('parses the contract copy with the method', () => {
        expect(Object.keys(loadService().service)).toContain('GetOrderFrequency');
    });

    it('sends customer dimension, the limit and the key, and maps an empty median to null', async () => {
        const asked: Array<Record<string, unknown>> = [];
        const address = await start(asked);
        const file = join(await mkdtemp(join(tmpdir(), 'of-')), 'key');
        await writeFile(file, 'k\n');
        const client = new OrderFrequencyClient({
            orderMetricsAddress: address,
            orderMetricsKeyFile: file,
            orderMetricsInsecure: true,
        } as never);
        const rows = await client.getOrderFrequency({
            from: new Date('2026-01-01T00:00:00Z'),
            to: new Date('2027-01-01T00:00:00Z'),
            timeZone: '',
            customerIds: ['c1'],
            limit: 21,
        });
        expect(rows[0]).toMatchObject({ orderCount: 1, medianIntervalDays: null });
        expect(asked[0]).toMatchObject({
            limit: 21,
            query: { dimension: 'DIMENSION_CUSTOMER', customerIds: ['c1'] },
        });
    });

    it('is not configured without an address', async () => {
        await expect(
            new OrderFrequencyClient({} as never).getOrderFrequency({
                from: new Date(),
                to: new Date(),
                timeZone: '',
                customerIds: [],
                limit: 1,
            }),
        ).rejects.toMatchObject({ kind: 'NOT_CONFIGURED' });
    });
});
