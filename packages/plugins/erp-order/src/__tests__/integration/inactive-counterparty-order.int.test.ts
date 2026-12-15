import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { orderCounterpartyInactive } from '../../inactive-counterparty-order';

const { schema, extra } = testSchemaOptions('inactive_cp_order');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let connection: TransactionalConnection;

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
    await dataSource.query(
        `CREATE TABLE counterparty (id int primary key, "isActive" boolean NOT NULL);
         CREATE TABLE customer (id int primary key, "customFieldsCounterpartyid" varchar);
         CREATE TABLE "order" (id int primary key, "customerId" int, "customFieldsIsexternal" boolean)`,
    );
    connection = {
        getRepository: () => ({ query: (sql: string, p?: unknown[]) => dataSource.query(sql, p) }),
    } as unknown as TransactionalConnection;
});
beforeEach(async () => {
    await dataSource.query(`TRUNCATE counterparty, customer, "order"`);
    await dataSource.query(
        `INSERT INTO counterparty VALUES (1, true), (2, false);
         INSERT INTO customer VALUES (10, '1'), (20, '2'), (30, NULL);
         INSERT INTO "order" VALUES (100, 10, NULL), (200, 20, NULL), (201, 20, true), (300, 30, NULL)`,
    );
});
afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('order under an inactive counterparty (real Postgres)', () => {
    it('refuses only an order of a customer whose counterparty is inactive', async () => {
        expect(await orderCounterpartyInactive(connection, ctx, 100)).toBe(false);
        expect(await orderCounterpartyInactive(connection, ctx, 200)).toBe(true);
        expect(await orderCounterpartyInactive(connection, ctx, 300)).toBe(false);
        expect(await orderCounterpartyInactive(connection, ctx, 999)).toBe(false);
    });

    it('never judges an ERP-imported order', async () => {
        expect(await orderCounterpartyInactive(connection, ctx, 201)).toBe(false);
    });

    it('orders normally again once the counterparty is reactivated', async () => {
        await dataSource.query(`UPDATE counterparty SET "isActive" = true WHERE id = 2`);
        expect(await orderCounterpartyInactive(connection, ctx, 200)).toBe(false);
    });
});
