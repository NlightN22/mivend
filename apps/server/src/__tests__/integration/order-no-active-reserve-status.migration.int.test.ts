import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderNoActiveReserveStatus1791810700000 } from '../../migrations/1791810700000-order-no-active-reserve-status';

const { schema, extra } = testSchemaOptions('no_active_reserve_migration');
let dataSource: DataSource;

const run = async (): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new OrderNoActiveReserveStatus1791810700000().up(runner);
    } finally {
        await runner.release();
    }
};

const statuses = async (): Promise<Record<number, string>> => {
    const rows: Array<{ id: number; s: string }> = await dataSource.query(
        `SELECT id, "customFieldsErpstatus" AS s FROM "order" ORDER BY id`,
    );
    return Object.fromEntries(rows.map(r => [r.id, r.s]));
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
        CREATE TABLE "order" (id int PRIMARY KEY, state varchar NOT NULL, "customFieldsIsexternal" boolean NOT NULL DEFAULT false,
            "customFieldsErpstatus" varchar, "customFieldsErpreserveuntil" timestamp,
            "customFieldsErpmarkedfordeletion" boolean, "customFieldsErporderstatus" varchar);
        CREATE TABLE erp_order_reserve (id serial PRIMARY KEY, "orderId" varchar NOT NULL);
        CREATE TABLE order_status_history_entry (id serial PRIMARY KEY, uuid uuid NOT NULL, "orderId" int NOT NULL,
            "previousStatus" varchar, status varchar NOT NULL, "occurredAt" timestamptz NOT NULL);
        CREATE TABLE order_status_reference (id serial PRIMARY KEY, code varchar NOT NULL UNIQUE, name varchar NOT NULL,
            rank int NOT NULL, terminal boolean NOT NULL DEFAULT false, "customerVisible" boolean NOT NULL DEFAULT false,
            description varchar NOT NULL DEFAULT '', source varchar NOT NULL DEFAULT 'erp',
            "customerGroup" varchar NOT NULL DEFAULT '', "isDeleted" boolean NOT NULL DEFAULT false,
            "sourceVersion" varchar NOT NULL);
        INSERT INTO "order" (id, state, "customFieldsIsexternal", "customFieldsErpstatus", "customFieldsErpreserveuntil",
            "customFieldsErpmarkedfordeletion", "customFieldsErporderstatus") VALUES
            (1, 'PaymentAuthorized', true, 'CONFIRMED', NULL, false, NULL),
            (2, 'PaymentAuthorized', true, 'CONFIRMED', NULL, NULL, ''),
            (3, 'PaymentAuthorized', true, 'CONFIRMED', NULL, false, NULL),
            (4, 'PaymentAuthorized', true, 'CONFIRMED', now(), false, NULL),
            (5, 'PaymentAuthorized', true, 'CONFIRMED', NULL, true, NULL),
            (6, 'PaymentAuthorized', true, 'CONFIRMED', NULL, false, 'raw'),
            (7, 'Delivered', true, 'DELIVERED', NULL, false, NULL),
            (8, 'Cancelled', true, 'CANCELLED', NULL, false, NULL),
            (9, 'PaymentAuthorized', false, 'CONFIRMED', NULL, false, NULL);
        INSERT INTO erp_order_reserve ("orderId") VALUES ('3');`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('no active reserve status migration (integration, real Postgres)', () => {
    it('moves only the external confirmed cohort without reserve, adds the row once, and is idempotent', async () => {
        await run();
        expect(await statuses()).toEqual({
            1: 'NO_ACTIVE_RESERVE',
            2: 'NO_ACTIVE_RESERVE',
            3: 'CONFIRMED',
            4: 'CONFIRMED',
            5: 'CONFIRMED',
            6: 'CONFIRMED',
            7: 'DELIVERED',
            8: 'CANCELLED',
            9: 'CONFIRMED',
        });
        const states = await dataSource.query(
            `SELECT count(*)::int AS n FROM "order" WHERE state <> 'PaymentAuthorized'`,
        );
        expect(states[0].n).toBe(2);

        await run();
        const history = await dataSource.query(
            `SELECT "orderId", "previousStatus", status FROM order_status_history_entry ORDER BY "orderId"`,
        );
        expect(history).toEqual([
            { orderId: 1, previousStatus: 'CONFIRMED', status: 'NO_ACTIVE_RESERVE' },
            { orderId: 2, previousStatus: 'CONFIRMED', status: 'NO_ACTIVE_RESERVE' },
        ]);
        const rows = await dataSource.query(
            `SELECT "customerGroup", terminal, "externalNoReserve" FROM order_status_reference WHERE code = 'NO_ACTIVE_RESERVE'`,
        );
        expect(rows).toEqual([
            { customerGroup: 'no_reserve', terminal: true, externalNoReserve: true },
        ]);
    });
});
