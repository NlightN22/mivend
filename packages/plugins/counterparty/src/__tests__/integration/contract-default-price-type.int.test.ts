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
        INSERT INTO price_type (code, "externalId", "isActive") VALUES ('a', 'pt-partner', true), ('b', 'pt-own', true), ('c', 'pt-off', false), ('optovaya', 'pt-default', true), ('branch-own', 'pt-branch', true), ('local', NULL, true);
        CREATE TABLE counterparty (id int PRIMARY KEY, "branchId" varchar);
        CREATE TABLE branch_settings (id serial PRIMARY KEY, "branchId" varchar, "defaultPriceTypeId" varchar);
        CREATE TABLE global_settings (id serial PRIMARY KEY, "customFieldsDefaultbranchid" varchar);
        INSERT INTO counterparty (id, "branchId") VALUES (14, 'b2'), (15, NULL);
        INSERT INTO branch_settings ("branchId", "defaultPriceTypeId") VALUES ('b1', '4'), ('b2', '5');
        INSERT INTO global_settings ("customFieldsDefaultbranchid") VALUES ('b1');
        INSERT INTO partner ("priceTypeId") VALUES (1), (3), (6);
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validTo") VALUES
            (1, 10, NULL), (1, 11, NULL), (1, 12, '2020-01-01'), (2, 13, NULL), (3, 16, NULL);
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

    it('skips an inactive partner type, then ends at the default of the branch settings when nothing is set', async () => {
        expect(await ask(13)).toBe('pt-own');
        expect(await ask(14)).toBe('pt-branch');
    });

    it('skips a partner type that has no external id and ends at the default', async () => {
        expect(await ask(16)).toBe('pt-default');
    });

    it('takes the global default branch when the counterparty has no branch or no row, with a slug coded price type as on prod', async () => {
        expect(await ask(15)).toBe('pt-default');
        expect(await ask(99)).toBe('pt-default');
    });
});
