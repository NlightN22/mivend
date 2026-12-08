import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { noUnitFilters } from '../../customer-base/customer-base.types';
import { CustomerBaseClient } from '../../customer-base/customer-base.client';
import type { UnitActivityRequest } from '../../customer-base/customer-base.types';
import { startEchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';
import type { EchoOrderMetricsServer } from '../../testing/echo-order-metrics-server';

let server: EchoOrderMetricsServer;
let dir: string;
let client: CustomerBaseClient;

const request = (over: Partial<UnitActivityRequest> = {}): UnitActivityRequest => ({
    counterpartyIds: ['a', 'b', 'c', 'd', 'e'],
    from: new Date('2026-09-08T00:00:00Z'),
    to: new Date('2026-12-07T00:00:00Z'),
    asOf: new Date('2026-12-06T00:00:00Z'),
    timeZone: 'UTC',
    sort: 'GAPS_SINCE_LAST_DESC',
    states: [],
    pageSize: 1000,
    pageToken: '',
    ...over,
});

beforeAll(async () => {
    server = await startEchoOrderMetricsServer('test-key');
    dir = await mkdtemp(join(tmpdir(), 'base-key-'));
    await writeFile(join(dir, 'key'), 'test-key');
    client = new CustomerBaseClient({
        orderMetricsAddress: server.address,
        orderMetricsKeyFile: join(dir, 'key'),
        orderMetricsInsecure: true,
    });
});

afterAll(async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
});

describe('customer base client over gRPC', () => {
    it('sends the counterparty unit, the ids, the sort and the states, and reads rows and counts', async () => {
        const page = await client.listUnitActivity(request({ states: ['LOST', 'NEW'] }));
        const asked = server.unitListRequests.at(-1) as {
            criteria: { unit: string; counterpartyIds: string[] };
            sort: string;
            states: string[];
            pageSize: number;
            cyclePolicy: { fallbackScope: string };
        };
        expect(asked.criteria.unit).toBe('ACTIVITY_UNIT_COUNTERPARTY');
        expect(asked.criteria.counterpartyIds).toEqual(['a', 'b', 'c', 'd', 'e']);
        expect(asked.sort).toBe('UNIT_SORT_GAPS_SINCE_LAST_DESC');
        expect(asked.states).toEqual(['UNIT_STATE_LOST', 'UNIT_STATE_NEW']);
        expect(page.rows.map(r => [r.unitId, r.state])).toEqual([
            ['c', 'LOST'],
            ['d', 'NEW'],
        ]);
        expect(page.rows[0]).toMatchObject({
            amount: '100.50',
            medianGapDays: '10.0',
            cycleDays: 10,
            cycleBasis: 'OWN',
        });
        expect(asked.cyclePolicy).toMatchObject({
            fallbackScope: 'CYCLE_FALLBACK_SCOPE_SAME_FILTER_SET',
        });
        expect(page.stateCounts).toEqual({ ACTIVE: 2, FADING: 1, LOST: 1, NEW: 1 });
    });

    it('follows the page token and sends no threshold or multiplier of its own', async () => {
        const first = await client.listUnitActivity(request({ pageSize: 2 }));
        expect(first.nextPageToken).toBe('2');
        const second = await client.listUnitActivity(request({ pageSize: 2, pageToken: '2' }));
        expect(second.rows.map(r => r.unitId)).toEqual(['c', 'd']);
        const asked = server.unitListRequests.at(-1) as Record<string, unknown>;
        for (const key of ['fadingGaps', 'lostGaps', 'minGapDays', 'lostDays']) {
            expect([undefined, '', 0]).toContain(asked[key]);
        }
    });

    it('sends the split and the manager option, and returns a row per dimension value', async () => {
        const rows = await client.getActiveUnitCount({
            from: new Date('2026-11-01T00:00:00Z'),
            to: new Date('2026-12-01T00:00:00Z'),
            timeZone: 'UTC',
            threshold: '',
            filters: noUnitFilters(),
            sets: [{ setId: 's1', unitIds: ['a'] }],
            split: { by: 'COUNTERPARTY_MANAGER', mainManagerOnly: true },
        });
        const asked = server.activeCountRequests.at(-1) as {
            criteria: Record<string, unknown>;
            splitDimension: string;
        };
        expect(asked.splitDimension).toBe('ACTIVITY_SPLIT_COUNTERPARTY_MANAGER');
        expect(asked.criteria).toMatchObject({ mainManagerOnly: true });
        expect(rows.map(r => [r.dimensionId, r.activeUnits])).toEqual([
            ['dim-a', 2],
            ['dim-b', 5],
            ['', 1],
        ]);
    });

    it('sends the counterparty unit, net sales without VAT, the threshold, the filters and the sets', async () => {
        const rows = await client.getActiveUnitCount({
            from: new Date('2026-11-01T00:00:00Z'),
            to: new Date('2026-12-01T00:00:00Z'),
            timeZone: 'UTC',
            threshold: '150.00',
            filters: {
                ...noUnitFilters(),
                manufacturerIds: ['m1'],
                counterpartyGroupIds: ['g1'],
                excludeProductIds: ['x1'],
            },
            sets: [
                { setId: 's1', unitIds: ['a', 'b'] },
                { setId: 's2', unitIds: ['b'] },
            ],
        });
        const asked = server.activeCountRequests.at(-1) as {
            criteria: Record<string, unknown>;
            granularity: string;
            splitDimension: string;
            unitSets: unknown[];
        };
        expect(asked.criteria).toMatchObject({
            unit: 'ACTIVITY_UNIT_COUNTERPARTY',
            basis: 'AMOUNT_BASIS_WITHOUT_VAT',
            threshold: '150.00',
            manufacturerIds: ['m1'],
            counterpartyGroupIds: ['g1'],
            excludeProductIds: ['x1'],
            counterpartyIds: [],
        });
        expect(asked.granularity).toBe('GRANULARITY_MONTH');
        expect(asked.unitSets).toEqual([
            { setId: 's1', unitIds: ['a', 'b'] },
            { setId: 's2', unitIds: ['b'] },
        ]);
        expect(rows.map(r => [r.setId, r.activeUnits])).toEqual([
            ['s1', 2],
            ['s2', 1],
        ]);
    });

    it('is refused without the key', async () => {
        const bad = new CustomerBaseClient({
            orderMetricsAddress: server.address,
            orderMetricsKeyFile: join(dir, 'key-missing'),
            orderMetricsInsecure: true,
        });
        await expect(bad.listUnitActivity(request())).rejects.toMatchObject({
            kind: 'NOT_CONFIGURED',
        });
    });
});
