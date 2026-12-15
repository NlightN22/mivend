import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateSettlementLinesReadService } from '../../rebate-settlement-lines-read.service';
import { createSettlementTables } from './settlement-lines-support';

// Real Postgres: the card reads one bounded page of a large breakdown, with the product named from the catalogue.
const { schema, extra } = testSchemaOptions('rebate_lines_read');
const ctx = {} as never;
const SETTLEMENT = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const TOTAL = 450;

let db: DataSource;
let read: RebateSettlementLinesReadService;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
    });
    await db.initialize();
    await createSettlementTables(db);
    await db.query(
        `CREATE TABLE product (id serial primary key, "customFieldsExternalid" varchar)`,
    );
    await db.query(
        `CREATE TABLE product_translation (id serial primary key, "baseId" int, "languageCode" varchar, name varchar)`,
    );
    await db.query(
        `CREATE TABLE product_variant (id serial primary key, "productId" int, sku varchar, "deletedAt" timestamp)`,
    );
    await db.query(`INSERT INTO product ("customFieldsExternalid") VALUES ('p1')`);
    await db.query(
        `INSERT INTO product_translation ("baseId", "languageCode", name) VALUES (1, 'en', 'Bolt'), (1, 'ru', 'Болт')`,
    );
    await db.query(`INSERT INTO product_variant ("productId", sku) VALUES (1, 'BOLT-1')`);
    await db.query(
        `INSERT INTO rebate_settlement_line ("settlementUuid", "documentId", "documentType", "documentDate", "documentNumber", "productErpId", quantity, "baseAmount", "rebateAmount")
         SELECT $1, 'd' || g, 'sale', '2027-01-10', 'N' || g, 'p1', 1.5, 1000, 20 FROM generate_series(1, ${TOTAL}) g`,
        [SETTLEMENT],
    );
    await db.query(
        `INSERT INTO rebate_settlement_line ("settlementUuid", "documentId", "documentType", "documentDate", "productErpId", "baseAmount", "rebateAmount")
         VALUES ($1, 'x1', 'sale', '2027-01-10', 'unknown', 5, 1)`,
        [OTHER],
    );
    read = new RebateSettlementLinesReadService(createTestConnection(db));
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('settlement lines read', () => {
    it('returns the total and only the requested page, in the stored order', async () => {
        const page = await read.page(ctx, SETTLEMENT, 100, 400);
        expect(page.totalItems).toBe(TOTAL);
        expect(page.items).toHaveLength(50);
        expect(page.items[0]).toMatchObject({
            documentId: 'd401',
            documentNumber: 'N401',
            productName: 'Болт',
            productSku: 'BOLT-1',
            quantity: '1.500',
            baseAmount: 1000,
            rebateAmount: 20,
        });
    });

    it('clamps an oversized or negative page and counts only with take 0', async () => {
        expect((await read.page(ctx, SETTLEMENT, 100_000, 0)).items).toHaveLength(200);
        expect((await read.page(ctx, SETTLEMENT, 10, -5)).items[0].documentId).toBe('d1');
        const counted = await read.page(ctx, SETTLEMENT, 0, 0);
        expect(counted).toEqual({ items: [], totalItems: TOTAL });
    });

    it('never mixes in the lines of another settlement and keeps an unknown product by its id', async () => {
        const page = await read.page(ctx, OTHER, 10, 0);
        expect(page.totalItems).toBe(1);
        expect(page.items[0]).toMatchObject({ productErpId: 'unknown', productName: null });
    });
});
