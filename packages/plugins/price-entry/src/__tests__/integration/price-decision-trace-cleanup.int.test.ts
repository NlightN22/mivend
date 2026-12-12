import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PriceDecisionTraceCleanupService } from '../../price-decision-trace-cleanup.service';

// Replicas of the two tables the cleanup reads (the core order entity needs a bootstrapped Vendure).
const DDL = `
CREATE TABLE "order" (id serial PRIMARY KEY, "orderPlacedAt" timestamp, state varchar NOT NULL DEFAULT 'AddingItems');
CREATE TABLE price_decision_trace (id serial PRIMARY KEY, "orderId" int NOT NULL, "createdAt" timestamp NOT NULL);
`;
const NOW = new Date('2026-12-12T00:00:00Z');
const daysAgo = (n: number): Date => new Date(NOW.getTime() - n * 86_400_000);

const { schema, extra } = testSchemaOptions('price_decision_trace_cleanup');
let dataSource: DataSource;
let service: PriceDecisionTraceCleanupService;

const remaining = async (): Promise<number[]> =>
    (
        await dataSource.query<Array<{ id: number }>>(
            `SELECT id FROM price_decision_trace ORDER BY id`,
        )
    ).map(r => r.id);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        synchronize: false,
    });
    await dataSource.initialize();
    await dataSource.query(DDL);
    const connection = {
        getRepository: () => ({ query: (sql: string, p: unknown[]) => dataSource.query(sql, p) }),
    } as unknown as TransactionalConnection;
    service = new PriceDecisionTraceCleanupService(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('PriceDecisionTraceCleanupService (integration, real Postgres)', () => {
    it('deletes old traces of unplaced or missing orders only, in batches, and a repeat deletes nothing', async () => {
        await dataSource.query(
            `INSERT INTO "order" (id, "orderPlacedAt", state) VALUES (1, NULL, 'AddingItems'), (2, $1, 'PaymentSettled'), (3, NULL, 'ArrangingPayment')`,
            [daysAgo(200)],
        );
        const trace = (orderId: number, created: Date): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO price_decision_trace ("orderId", "createdAt") VALUES ($1, $2)`,
                [orderId, created],
            );
        await trace(1, daysAgo(120)); // 1 unplaced, old: deleted
        await trace(1, daysAgo(100)); // 2 unplaced, old: deleted
        await trace(1, daysAgo(10)); // 3 unplaced, recent: kept
        await trace(2, daysAgo(150)); // 4 placed, old: kept
        await trace(99, daysAgo(120)); // 5 order gone, old: deleted
        await trace(99, daysAgo(5)); // 6 order gone, recent: kept
        await trace(3, daysAgo(200)); // 7 unplaced but in checkout, old: kept (nothing rewrites it)

        const deleted = await service.run({} as RequestContext, 90, 2, NOW);

        expect(deleted).toBe(3);
        expect(await remaining()).toEqual([3, 4, 6, 7]);
        expect(await service.run({} as RequestContext, 90, 2, NOW)).toBe(0);
    });
});
