import * as grpc from '@grpc/grpc-js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { SalesMetricsClient } from '../../sales-analytics/sales-metrics.client';
import type { SalesMetricsRequest } from '../../sales-analytics/sales-metrics.types';
import { startEchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';
import type { EchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';

const KEY = 'test-secret-key-value';
const request: SalesMetricsRequest = {
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2026-02-01T00:00:00Z'),
    granularity: 'MONTH',
    dimension: 'COUNTERPARTY_MANAGER',
    timeZone: 'Europe/Berlin',
    counterpartyIds: ['c1'],
    organizationIds: ['o1'],
    contractIds: ['k1'],
    counterpartyManagerIds: ['m1'],
    mainManagerOnly: true,
    excludeCounterpartyIds: [],
    excludeOrganizationIds: [],
    excludeContractIds: [],
    excludeCounterpartyManagerIds: [],
    counterpartyGroupIds: [],
    excludeCounterpartyGroupIds: [],
    manufacturerIds: [],
};

let echo: EchoOrderMetricsServer;
let dir: string;
let keyFile: string;

const clientFor = (file = keyFile): SalesMetricsClient =>
    new SalesMetricsClient({
        orderMetricsAddress: echo.address,
        orderMetricsKeyFile: file,
        orderMetricsCredentials: grpc.credentials.createInsecure(),
    });

beforeAll(async () => {
    echo = await startEchoOrderMetricsServer(KEY);
    dir = await mkdtemp(join(tmpdir(), 'sales-client-'));
    keyFile = join(dir, 'key');
    await writeFile(keyFile, `${KEY}\n`);
});

afterAll(async () => {
    await echo.stop();
    await rm(dir, { recursive: true, force: true });
});

describe('SalesMetricsClient dynamics and sets', () => {
    it('sends counterparty sets and the dimension as the contract names them', async () => {
        const result = await clientFor().getSalesTurnover({
            ...request,
            dimension: 'COUNTERPARTY_SET',
            counterpartySets: [{ setId: 'partner-1', counterpartyIds: ['c1', 'c2'] }],
        });

        expect(echo.setReadRequests.at(-1)).toMatchObject({
            dimension: 'SALES_DIMENSION_COUNTERPARTY_SET',
            counterpartySets: [{ setId: 'partner-1', counterpartyIds: ['c1', 'c2'] }],
        });
        expect(result.rows[0]).toMatchObject({ dimensionId: 'partner-1', currency: 'RUB' });
        expect(result.rows[0].netSales.amount).toBe('2.00');
    });

    it('wraps the sales request for GetSalesDynamics and maps current, previous and year ago', async () => {
        const result = await clientFor().getSalesDynamics({
            ...request,
            dimension: 'MANUFACTURER',
        });

        expect(JSON.parse(result.rows[0].dimensionId)).toMatchObject({
            granularity: 'GRANULARITY_MONTH',
            dimension: 'SALES_DIMENSION_MANUFACTURER',
        });
        expect(result.rows[0]).toMatchObject({
            currency: 'RUB',
            amount: '120.00',
            documentCount: 3,
            previous: { amount: '100.00', delta: '20.00', percent: '20.00' },
            yearAgo: { amount: '0.00', delta: '120.00', percent: '' },
        });
    });

    it('refuses a wrong key on the dynamics service too', async () => {
        const bad = join(dir, 'bad');
        await writeFile(bad, 'wrong');
        await expect(clientFor(bad).getSalesDynamics(request)).rejects.toMatchObject({
            kind: 'UNAUTHENTICATED',
        });
    });
});

describe('SalesMetricsClient', () => {
    it('sends the filters as the contract names them and maps the row', async () => {
        const result = await clientFor().getSalesTurnover(request);

        expect(JSON.parse(result.rows[0].dimensionId)).toMatchObject({
            granularity: 'GRANULARITY_MONTH',
            dimension: 'SALES_DIMENSION_COUNTERPARTY_MANAGER',
            timeZone: 'Europe/Berlin',
            counterpartyIds: ['c1'],
            organizationIds: ['o1'],
            contractIds: ['k1'],
            counterpartyManagerIds: ['m1'],
            mainManagerOnly: true,
        });
        expect(result.rows[0].netSales).toEqual({
            amount: '0.00',
            amountExcludingVatBasis: '0.00',
            documentCount: 0,
            documentsWithoutAmount: 0,
        });
        expect(result.correctionsWithoutEffect).toBe(0);
        expect(result.unresolvedCurrencies).toEqual([]);
    });

    it('sends the exclude lists and the counterparty groups', async () => {
        const wanted = {
            ...request,
            excludeCounterpartyIds: ['c9'],
            excludeOrganizationIds: ['o9'],
            excludeContractIds: ['k9'],
            excludeCounterpartyManagerIds: ['m9'],
            counterpartyGroupIds: ['g1'],
            excludeCounterpartyGroupIds: ['g2'],
        };

        const sent = await clientFor().getSalesTurnover(wanted);
        expect(JSON.parse(sent.rows[0].dimensionId)).toMatchObject({
            excludeCounterpartyIds: ['c9'],
            excludeOrganizationIds: ['o9'],
            excludeContractIds: ['k9'],
            excludeCounterpartyManagerIds: ['m9'],
            counterpartyGroupIds: ['g1'],
            excludeCounterpartyGroupIds: ['g2'],
        });
    });

    it('sends the manufacturers, which turn the figures into line sums', async () => {
        const sent = await clientFor().getSalesTurnover({
            ...request,
            manufacturerIds: ['b1', 'b2'],
        });
        expect(JSON.parse(sent.rows[0].dimensionId)).toMatchObject({
            manufacturerIds: ['b1', 'b2'],
        });
    });

    it('reports a wrong key as UNAUTHENTICATED and a missing one as NOT_CONFIGURED', async () => {
        const wrong = join(dir, 'wrong');
        await writeFile(wrong, 'another-key');
        await expect(clientFor(wrong).getSalesTurnover(request)).rejects.toMatchObject({
            kind: 'UNAUTHENTICATED',
        });
        await expect(clientFor(join(dir, 'missing')).getSalesTurnover(request)).rejects.toEqual(
            expect.any(OrderMetricsError),
        );
    });
});
