import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { ForbiddenError } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SpecialTermsPriceTypeService } from '../../special-terms-price-type.service';

// Real Postgres: the customer's own price type comes from its main contract.
const { schema, extra } = testSchemaOptions('special_terms_price_type');
const ctx = {} as never;

let db: DataSource;
let allowed: string[] = [];
let visible: string[] = [];

const service = (): SpecialTermsPriceTypeService =>
    new SpecialTermsPriceTypeService(
        createTestConnection(db),
        {
            visibleIdsAmong: async (_ctx: unknown, ids: string[]) =>
                ids.filter(id => visible.includes(id)),
        } as never,
        { isCodeAllowed: async (_ctx: unknown, code: string) => allowed.includes(code) } as never,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE counterparty (id serial primary key, "mainContractId" varchar)`);
    await db.query(
        `CREATE TABLE contract (id serial primary key, "erpId" varchar, "isActive" boolean, "priceTypeId" varchar)`,
    );
    await db.query(
        `CREATE TABLE price_type (id serial primary key, code varchar, name varchar, "externalId" varchar, "isActive" boolean)`,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    allowed = [];
    visible = ['1', '2', '3'];
    await db.query(`TRUNCATE counterparty, contract, price_type RESTART IDENTITY`);
    await db.query(
        `INSERT INTO price_type (code, name, "externalId", "isActive") VALUES ('wholesale', 'Wholesale', 'pt-1', true), ('special', 'Special', 'pt-2', true), ('old', 'Old', 'pt-3', false)`,
    );
    await db.query(
        `INSERT INTO contract ("erpId", "isActive", "priceTypeId") VALUES ('k-1', true, 'pt-1'), ('k-2', true, 'pt-1'), ('k-3', true, 'pt-2'), ('k-4', false, 'pt-1'), ('k-5', true, 'pt-3')`,
    );
    await db.query(
        `INSERT INTO counterparty ("mainContractId") VALUES ('k-1'), ('k-2'), ('k-3'), ('k-4'), ('k-5'), (NULL)`,
    );
});

describe('SpecialTermsPriceTypeService.forCounterparty', () => {
    it('reads the price type of the main contract', async () => {
        expect(await service().forCounterparty(ctx, '1')).toEqual({
            code: 'wholesale',
            name: 'Wholesale',
        });
    });

    it('is null without a main contract, an inactive contract or type, and a hidden customer', async () => {
        for (const id of ['4', '5', '6']) visible.push(id);
        expect(await service().forCounterparty(ctx, '4')).toBeNull();
        expect(await service().forCounterparty(ctx, '5')).toBeNull();
        expect(await service().forCounterparty(ctx, '6')).toBeNull();
        visible = [];
        expect(await service().forCounterparty(ctx, '1')).toBeNull();
    });
});

describe('SpecialTermsPriceTypeService.assertAllowed', () => {
    it('lets a code the caller may read through, whoever the customers are', async () => {
        allowed = ['special'];
        await service().assertAllowed(ctx, 'special', ['1']);
    });

    it('lets the customers own price type through for a caller who may read none', async () => {
        await service().assertAllowed(ctx, 'wholesale', ['1', '2']);
    });

    it('refuses a code that is not the own type of every customer', async () => {
        await expect(service().assertAllowed(ctx, 'wholesale', ['1', '3'])).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        await expect(service().assertAllowed(ctx, 'special', ['1'])).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });

    it('refuses a hidden customer, an unknown customer and a company-wide filing', async () => {
        visible = ['1'];
        await expect(service().assertAllowed(ctx, 'wholesale', ['1', '2'])).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        await expect(service().assertAllowed(ctx, 'wholesale', ['99'])).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        await expect(service().assertAllowed(ctx, 'wholesale', [])).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });
});
