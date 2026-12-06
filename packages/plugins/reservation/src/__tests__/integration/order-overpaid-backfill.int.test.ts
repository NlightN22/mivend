import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderOverpaidBackfillService } from '../../order-overpaid-backfill.service';

const { schema, extra } = testSchemaOptions('order_overpaid_backfill');
let dataSource: DataSource;
const ctx = {} as RequestContext;
const run = vi.fn();
const recordFailure = vi.fn();

const connection = {
    getRepository: () => ({ query: (s: string, p?: unknown[]) => dataSource.query(s, p) }),
};
const service = new OrderOverpaidBackfillService(
    connection as never,
    { registerHandler: vi.fn() } as never,
    { run, recordFailure } as never,
);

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
        CREATE TABLE "order" (id int PRIMARY KEY, state varchar, active boolean,
            "subTotalWithTax" int, "shippingWithTax" int, "customFieldsErppaidamount" int);
        CREATE TABLE check_result ("subjectType" varchar, "subjectId" varchar, "checkCode" varchar);
        INSERT INTO "order" VALUES
            (1, 'PaymentSettled', false, 900, 100, 1250),
            (2, 'PaymentSettled', false, 900, 100, 1000),
            (3, 'PaymentSettled', false, 900, 100, NULL),
            (4, 'Cancelled',      false, 900, 100, 1250),
            (5, 'AddingItems',    true,  900, 100, 1250),
            (6, 'PaymentSettled', false, 900, 100, 1250),
            (7, 'PaymentSettled', false, 900, 100, 2000);
        INSERT INTO check_result VALUES ('order', '6', 'order.overpaid');`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('overpaid backfill (integration, real Postgres)', () => {
    it('runs the on-edit checks only for placed, live, overpaid orders without the finding', async () => {
        const done = await service.backfill(ctx);

        expect(done).toBe(2);
        expect(run.mock.calls.map(c => [c[1], c[2]])).toEqual([
            ['1', 'on-edit'],
            ['7', 'on-edit'],
        ]);
    });

    it('records a failing order and goes on with the rest', async () => {
        run.mockReset();
        run.mockRejectedValueOnce(new Error('boom'));

        await service.backfill(ctx);

        expect(recordFailure).toHaveBeenCalledWith('1', 'on-edit', expect.any(Error));
        expect(run).toHaveBeenCalledTimes(2);
    });
});
