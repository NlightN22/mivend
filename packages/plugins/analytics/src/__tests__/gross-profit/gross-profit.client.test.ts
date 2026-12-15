import * as grpc from '@grpc/grpc-js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GrossProfitClient } from '../../gross-profit/gross-profit.client';
import { emptyGrossProfitFilters } from '../../gross-profit/gross-profit.types';
import type { GrossProfitRequest } from '../../gross-profit/gross-profit.types';
import { startEchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';
import type { EchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';

const KEY = 'test-secret-key-value';
const request: GrossProfitRequest = {
    ...emptyGrossProfitFilters(),
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2026-02-01T00:00:00Z'),
    granularity: 'NONE',
    dimension: 'COUNTERPARTY',
    timeZone: 'Europe/Berlin',
    counterpartyIds: ['c1'],
    organizationIds: ['o1'],
    manufacturerIds: ['b1'],
    productIds: ['p1'],
    excludeProductIds: ['p2'],
    propertyFilters: [{ propertyId: 'pr1', valueIds: ['v1'] }],
};

let echo: EchoOrderMetricsServer;
let dir: string;
let keyFile: string;

beforeAll(async () => {
    echo = await startEchoOrderMetricsServer(KEY);
    dir = await mkdtemp(join(tmpdir(), 'gross-profit-client-'));
    keyFile = join(dir, 'key');
    await writeFile(keyFile, `${KEY}\n`);
});

afterAll(async () => {
    await echo.stop();
    await rm(dir, { recursive: true, force: true });
});

const client = (file = keyFile): GrossProfitClient =>
    new GrossProfitClient({
        orderMetricsAddress: echo.address,
        orderMetricsKeyFile: file,
        orderMetricsCredentials: grpc.credentials.createInsecure(),
    });

describe('GrossProfitClient', () => {
    it('sends the sales basis and the filters as the contract names them', async () => {
        const [row] = await client().getGrossProfit(request);

        expect(JSON.parse(row.dimensionId)).toMatchObject({
            basis: 'GROSS_PROFIT_BASIS_SALES',
            granularity: 'GRANULARITY_NONE',
            dimension: 'GROSS_PROFIT_DIMENSION_COUNTERPARTY',
            timeZone: 'Europe/Berlin',
            counterpartyIds: ['c1'],
            organizationIds: ['o1'],
            manufacturerIds: ['b1'],
            productIds: ['p1'],
            excludeProductIds: ['p2'],
            propertyFilters: [{ propertyId: 'pr1', valueIds: ['v1'] }],
        });
    });

    it('maps the coverage and leaves the money of a foreign-currency row null, never zero', async () => {
        const [row] = await client().getGrossProfit(request);

        expect(row.coverage).toEqual({ linesTotal: 3, linesWithCost: 2, linesEstimated: 1 });
        expect(row.revenueNet).toBe('0.00');
        expect(row.cost).toBeNull();
        expect(row.coveredRetroBonus).toBeNull();
        expect(row.retroBonus).toBe('12.50');
        expect(row.grossProfit).toBeNull();
    });

    it('rejects a wrong key', async () => {
        const wrong = join(dir, 'wrong');
        await writeFile(wrong, 'another-key');
        await expect(client(wrong).getGrossProfit(request)).rejects.toMatchObject({
            kind: 'UNAUTHENTICATED',
        });
    });
});
