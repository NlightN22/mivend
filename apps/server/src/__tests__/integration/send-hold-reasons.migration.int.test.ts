import { DataSource, type MigrationInterface } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SendHoldCourierReason1791702700000 } from '../../migrations/1791702700000-send-hold-courier-reason';

const { schema, extra } = testSchemaOptions('send_hold_reasons_migration');
const HELD = 'held by an order check policy (pre-send-to-erp)';
let dataSource: DataSource;

const migrate = async (migration: MigrationInterface): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await migration.up(runner);
    } finally {
        await runner.release();
    }
};

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(`
        CREATE TABLE integration_outbox (id serial PRIMARY KEY, event_type varchar, status varchar, last_error text);
        CREATE TABLE check_stale_request (uuid uuid NOT NULL, kind varchar NOT NULL, key varchar NOT NULL,
            version int NOT NULL DEFAULT 1, "updatedAt" timestamp NOT NULL DEFAULT now(),
            "claimedUntil" timestamptz, "claimToken" uuid, UNIQUE (kind, key));
        INSERT INTO integration_outbox (event_type, status, last_error) VALUES
            ('order.confirmed', 'skipped', 'courier delivery without a trading point'),
            ('order.confirmed', 'pending', 'courier delivery without a trading point'),
            ('order.confirmed', 'skipped', 'order has no lines'),
            ('order.released', 'skipped', 'courier delivery without a trading point');`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('send hold reasons migration (integration, real Postgres)', () => {
    it('rewrites only skipped order.confirmed rows, marks the code stale, and is idempotent', async () => {
        await migrate(new SendHoldCourierReason1791702700000());
        await migrate(new SendHoldCourierReason1791702700000());

        const rows = await dataSource.query(
            `SELECT last_error FROM integration_outbox ORDER BY id`,
        );
        expect(rows.map((r: { last_error: string }) => r.last_error)).toEqual([
            HELD,
            'courier delivery without a trading point',
            'order has no lines',
            'courier delivery without a trading point',
        ]);
        const stale = await dataSource.query(`SELECT kind, key, version FROM check_stale_request`);
        expect(stale).toEqual([
            { kind: 'check-code', key: 'delivery.freight-trading-point', version: 2 },
        ]);
    });
});
