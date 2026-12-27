import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PartnerPriceType1791861000000 } from '../../migrations/1791861000000-partner-price-type';

const { schema, extra } = testSchemaOptions('partner_price_type_migration');
let dataSource: DataSource;

const up = async (): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new PartnerPriceType1791861000000().up(runner);
    } finally {
        await runner.release();
    }
};

const types = async (): Promise<Record<string, number | null>> => {
    const rows: Array<{ id: number; priceTypeId: number | null }> = await dataSource.query(
        `SELECT id, "priceTypeId" FROM partner ORDER BY id`,
    );
    return Object.fromEntries(rows.map(r => [String(r.id), r.priceTypeId]));
};

async function link(
    partnerId: number,
    counterpartyId: number,
    validTo: string | null = null,
): Promise<void> {
    await dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validTo") VALUES ($1, $2, $3)`,
        [partnerId, counterpartyId, validTo],
    );
}

async function customerOf(counterpartyId: number): Promise<number> {
    const rows: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO customer ("customFieldsCounterpartyid") VALUES ($1) RETURNING id`,
        [String(counterpartyId)],
    );
    return rows[0].id;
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
    for (const ddl of [
        `CREATE TABLE price_type (id serial PRIMARY KEY, "externalId" varchar, "isActive" boolean DEFAULT true, "isPurchase" boolean DEFAULT false)`,
        `CREATE TABLE partner (id serial PRIMARY KEY, "priceTypeId" int)`,
        `CREATE TABLE partner_counterparty (id serial PRIMARY KEY, "partnerId" int, "counterpartyId" int, "validTo" date)`,
        `CREATE TABLE counterparty (id serial PRIMARY KEY, "mainContractId" varchar)`,
        `CREATE TABLE customer (id serial PRIMARY KEY, "customFieldsCounterpartyid" varchar)`,
        `CREATE TABLE contract (id serial PRIMARY KEY, "erpId" varchar, "priceTypeId" varchar, "isActive" boolean)`,
        `CREATE TABLE customer_price_type (id serial PRIMARY KEY, "customerId" varchar, "priceTypeId" int)`,
    ]) {
        await dataSource.query(ddl);
    }
    await dataSource.query(
        `INSERT INTO price_type ("externalId", "isPurchase") VALUES ('pt1', false), ('pt2', false), ('buy', true)`,
    );
    await dataSource.query(`INSERT INTO partner DEFAULT VALUES`);
    await dataSource.query(`INSERT INTO partner DEFAULT VALUES`);
    await dataSource.query(`INSERT INTO partner DEFAULT VALUES`);
    await dataSource.query(`INSERT INTO partner DEFAULT VALUES`);
    await dataSource.query(`UPDATE partner SET "priceTypeId" = 2 WHERE id = 3`);
    // partner 1: two counterparties agreeing on pt1 (one by active contract, one by customer type)
    await dataSource.query(
        `INSERT INTO counterparty ("mainContractId") VALUES ('k1'), (NULL), ('k3'), ('k2'), ('kd'), (NULL)`,
    );
    await dataSource.query(
        `INSERT INTO contract ("erpId", "priceTypeId", "isActive") VALUES ('k1','pt1',true), ('k2','pt1',true), ('k3','pt2',true), ('kd','pt2',false)`,
    );
    await link(1, 1);
    await link(1, 2);
    await link(2, 3);
    await link(3, 4);
    await link(4, 5, '2020-01-01');
    await customerOf(1);
    await dataSource.query(
        `INSERT INTO customer_price_type ("customerId", "priceTypeId") VALUES ('${await customerOf(2)}', 1)`,
    );
    await customerOf(3);
    // partner 2: counterparty 3 priced pt2 by contract, counterparty 6 pt1 by customer type: disagree
    await link(2, 6);
    await dataSource.query(
        `INSERT INTO customer_price_type ("customerId", "priceTypeId") VALUES ('${await customerOf(6)}', 1)`,
    );
    await customerOf(4);
    await customerOf(5);
    await up();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('partner price type migration', () => {
    it('fills agreeing partners only', async () => {
        const result = await types();
        expect(result['1']).toBe(1);
        expect(result['2']).toBeNull();
    });

    it('keeps a type already set and ignores closed links and inactive contracts', async () => {
        const result = await types();
        expect(result['3']).toBe(2);
        expect(result['4']).toBeNull();
    });

    it('is idempotent', async () => {
        const before = await types();
        await up();
        expect(await types()).toEqual(before);
    });
});
