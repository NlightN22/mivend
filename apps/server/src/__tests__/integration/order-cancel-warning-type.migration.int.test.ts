import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OrderCancelWarningType1791863000000 } from '../../migrations/1791863000000-order-cancel-warning-type';

const { schema, extra } = testSchemaOptions('order_cancel_warning_type_migration');
let dataSource: DataSource;

const enabledFrom = async (): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT to_char("enabledFrom", 'YYYY-MM-DD') AS d FROM notification_type_setting WHERE code = 'order-cancel-warning'`,
        )
    ).map((r: { d: string | null }) => r.d);

const today = async (): Promise<string> =>
    (await dataSource.query(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d`))[0].d;

async function run(direction: 'up' | 'down'): Promise<void> {
    const qr = dataSource.createQueryRunner();
    try {
        await new OrderCancelWarningType1791863000000()[direction](qr);
    } finally {
        await qr.release();
    }
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(`DROP TABLE IF EXISTS notification_type_setting`);
    await dataSource.query(`CREATE TABLE notification_type_setting (
        id serial PRIMARY KEY, uuid uuid NOT NULL, code varchar NOT NULL UNIQUE, "enabledFrom" date)`);
});

describe('order cancel warning type migration (real Postgres)', () => {
    it('adds the type enabled from today when it has no row, and a repeat adds nothing', async () => {
        await run('up');
        await run('up');
        expect(await enabledFrom()).toEqual([await today()]);
    });

    it('enables a row registered disabled', async () => {
        await dataSource.query(
            `INSERT INTO notification_type_setting (uuid, code) VALUES (gen_random_uuid(), 'order-cancel-warning')`,
        );
        await run('up');
        expect(await enabledFrom()).toEqual([await today()]);
    });

    it('keeps a date staff already set', async () => {
        await dataSource.query(
            `INSERT INTO notification_type_setting (uuid, code, "enabledFrom") VALUES (gen_random_uuid(), 'order-cancel-warning', '2030-01-01')`,
        );
        await run('up');
        expect(await enabledFrom()).toEqual(['2030-01-01']);
    });

    it('down removes the row', async () => {
        await run('up');
        await run('down');
        expect(await enabledFrom()).toEqual([]);
    });
});
