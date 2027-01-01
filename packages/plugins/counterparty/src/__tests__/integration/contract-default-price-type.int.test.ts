import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { defaultPriceTypeExternalId } from '../../contract-default-price-type';

const { schema, extra } = testSchemaOptions('contract_default_price_type');
let dataSource: DataSource;
const ask = (counterpartyId: number): Promise<string | null> =>
    defaultPriceTypeExternalId(
        createTestConnection(dataSource),
        testRequestContext,
        counterpartyId,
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
        CREATE TABLE price_type (id serial PRIMARY KEY, code varchar, "externalId" varchar, "isActive" boolean);
        CREATE TABLE partner (id serial PRIMARY KEY, "priceTypeId" int);
        CREATE TABLE partner_counterparty (id serial PRIMARY KEY, "partnerId" int, "counterpartyId" int, "validTo" date);
        CREATE TABLE customer (id serial PRIMARY KEY, "customFieldsCounterpartyid" varchar);
        CREATE TABLE customer_price_type (id serial PRIMARY KEY, "customerId" varchar, "priceTypeId" int);
        INSERT INTO price_type (code, "externalId", "isActive") VALUES ('a', 'pt-partner', true), ('b', 'pt-own', true), ('c', 'pt-off', false), ('WHOLESALE', 'pt-wholesale', true);
        INSERT INTO partner ("priceTypeId") VALUES (1), (3);
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validTo") VALUES
            (1, 10, NULL), (1, 11, NULL), (1, 12, '2020-01-01'), (2, 13, NULL);
        INSERT INTO customer ("customFieldsCounterpartyid") VALUES ('11'), ('12'), ('13'), ('14');
        INSERT INTO customer_price_type ("customerId", "priceTypeId") VALUES (1, 2), (2, 2), (3, 2);
    `);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('the price type a new contract starts with', () => {
    it('is the partner type, ahead of the counterparty own type', async () => {
        expect(await ask(10)).toBe('pt-partner');
        expect(await ask(11)).toBe('pt-partner');
    });

    it('falls back to the counterparty own type once the partner link has ended', async () => {
        expect(await ask(12)).toBe('pt-own');
    });

    it('skips an inactive partner type, and ends at the wholesale type when nothing is set', async () => {
        expect(await ask(13)).toBe('pt-own');
        expect(await ask(14)).toBe('pt-wholesale');
        expect(await ask(99)).toBe('pt-wholesale');
    });
});
