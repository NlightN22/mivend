import { DataSource, type MigrationInterface } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SendHoldDataReasons1791702800000 } from '../../migrations/1791702800000-send-hold-data-reasons';

const { schema, extra } = testSchemaOptions('send_hold_data_reasons_migration');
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
            ('order.confirmed', 'skipped', 'no Counterparty for customer 5'),
            ('order.confirmed', 'skipped', 'no active contract for counterparty cp-1'),
            ('order.confirmed', 'pending', 'no Counterparty for customer 6'),
            ('order.confirmed', 'skipped', 'courier delivery without a trading point'),
            ('order.released', 'skipped', 'no Counterparty for customer 7');`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('send hold reasons migration (integration, real Postgres)', () => {
    it('rewrites only skipped order.confirmed rows, marks the code stale, and is idempotent', async () => {
        await migrate(new SendHoldDataReasons1791702800000());
        await migrate(new SendHoldDataReasons1791702800000());

        const rows = await dataSource.query(
            `SELECT last_error FROM integration_outbox ORDER BY id`,
        );
        expect(rows.map((r: { last_error: string }) => r.last_error)).toEqual([
            HELD,
            HELD,
            'no Counterparty for customer 6',
            'courier delivery without a trading point',
            'no Counterparty for customer 7',
        ]);
        const stale = await dataSource.query(
            `SELECT kind, key, version FROM check_stale_request ORDER BY key`,
        );
        expect(stale).toEqual([
            { kind: 'check-code', key: 'erp.buyer-counterparty-missing', version: 2 },
            { kind: 'check-code', key: 'order.contract-unresolved', version: 2 },
        ]);
    });
});
