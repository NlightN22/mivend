import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderShippableAmountService } from '../../order-shippable-amount.service';

const { schema, extra } = testSchemaOptions('order_shippable_open');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let service: OrderShippableAmountService;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "order" (id int PRIMARY KEY, "customFieldsErpstatus" varchar)`,
    );
    await dataSource.query(`CREATE TABLE order_status_reference (code varchar, shipped boolean,
        cancelled boolean, rejected boolean, "isDeleted" boolean)`);
    const connection = {
        getRepository: () => ({ query: (sql: string, p: unknown[]) => dataSource.query(sql, p) }),
    } as unknown as TransactionalConnection;
    service = new OrderShippableAmountService(connection, {} as never);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE "order", order_status_reference');
    await dataSource.query(`INSERT INTO order_status_reference VALUES
        ('new', false, false, false, false), ('shipped', true, false, false, false)`);
});

const order = (id: number, state = 'PaymentSettled'): Order =>
    ({ id, state, totalWithTax: 5000, customFields: {} }) as never;

describe('OrderShippableAmountService.forDisplay open-order SQL (real Postgres)', () => {
    it('a shipped order shows the ordered total, not today stock', async () => {
        await dataSource.query(`INSERT INTO "order" VALUES (1, 'shipped')`);
        expect(await service.forDisplay(ctx, order(1))).toBe(5000);
    });

    it('a cancelled order shows the ordered total without a stock read', async () => {
        await dataSource.query(`INSERT INTO "order" VALUES (2, 'new')`);
        expect(await service.forDisplay(ctx, order(2, 'Cancelled'))).toBe(5000);
    });
});
