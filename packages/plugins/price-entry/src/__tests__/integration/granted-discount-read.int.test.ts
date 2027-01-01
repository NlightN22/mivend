import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import {
    GrantedDiscountReadService,
    MAX_GRANTED_DISCOUNT_FACTS_PER_ORDER,
} from '../../granted-discount-read.service';

const { schema, extra } = testSchemaOptions('granted_discount_read');
let dataSource: DataSource;
let service: GrantedDiscountReadService;
let seq = 0;

const asUser = (userId: number): RequestContext =>
    ({ activeUserId: userId, languageCode: 'en' }) as unknown as RequestContext;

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
        CREATE TABLE counterparty (id int primary key, "erpId" varchar);
        CREATE TABLE customer (id int primary key, "userId" int, "customFieldsCounterpartyid" int);
        CREATE TABLE "order" (id int primary key, "customerId" int, "customFieldsCounterpartyid" int,
            "customFieldsErporderid" varchar);
        CREATE TABLE product (id int primary key, "customFieldsExternalid" varchar, "deletedAt" timestamp);
        CREATE TABLE product_translation (id serial primary key, "baseId" int, "languageCode" varchar, name varchar);
        CREATE TABLE product_variant (id serial primary key, "productId" int, sku varchar, "deletedAt" timestamp);
        CREATE TABLE erp_sales_document (id serial primary key, "erpId" varchar, kind varchar, number varchar,
            date timestamp, posted boolean, "deletionMarked" boolean, "isDeleted" boolean, currency varchar);
        CREATE TABLE granted_discount (id serial primary key, "erpId" varchar, "sourceDocumentId" varchar,
            "counterpartyErpId" varchar, "productErpId" varchar, "orderEntityId" varchar, condition varchar,
            "discountAmount" float, "isDeleted" boolean default false);
    `);
    const connection = {
        getRepository: () => ({ query: (sql: string, p?: unknown[]) => dataSource.query(sql, p) }),
    } as unknown as TransactionalConnection;
    service = new GrantedDiscountReadService(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE counterparty, customer, "order", product, product_translation, product_variant, erp_sales_document, granted_discount RESTART IDENTITY',
    );
    await dataSource.query(`
        INSERT INTO counterparty VALUES (1,'cp-a'),(2,'cp-b');
        INSERT INTO customer VALUES (10,100,1),(20,200,2);
        INSERT INTO "order" VALUES (1,10,1,'erp-order-1'),(2,20,2,'erp-order-2'),(3,10,1,NULL);
        INSERT INTO product VALUES (1,'prod-1',NULL),(2,'prod-2',NULL);
        INSERT INTO product_translation ("baseId","languageCode",name)
            VALUES (1,'ru','Товар 1'),(1,'en','Product 1'),(2,'en','Product 2');
        INSERT INTO product_variant ("productId",sku) VALUES (1,'SKU-1'),(2,'SKU-2');
    `);
});

async function shipment(
    erpId: string,
    over: {
        number?: string;
        posted?: boolean;
        marked?: boolean;
        deleted?: boolean;
        date?: string;
    } = {},
): Promise<void> {
    await dataSource.query(
        `INSERT INTO erp_sales_document ("erpId",kind,number,date,posted,"deletionMarked","isDeleted",currency)
         VALUES ($1,'goods-and-services-sale',$2,$3,$4,$5,$6,'RUB')`,
        [
            erpId,
            over.number ?? erpId,
            over.date ?? '2026-12-01T10:00:00Z',
            over.posted ?? true,
            over.marked ?? false,
            over.deleted ?? false,
        ],
    );
}

async function fact(f: {
    doc: string;
    product?: string;
    order?: string | null;
    counterparty?: string;
    amount: number;
    condition?: string | null;
    deleted?: boolean;
}): Promise<void> {
    seq += 1;
    await dataSource.query(
        `INSERT INTO granted_discount ("erpId","sourceDocumentId","counterpartyErpId","productErpId","orderEntityId",condition,"discountAmount","isDeleted")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
            `gd-${seq}`,
            f.doc,
            f.counterparty ?? 'cp-a',
            f.product ?? 'prod-1',
            f.order === undefined ? 'erp-order-1' : f.order,
            f.condition ?? null,
            f.amount,
            f.deleted ?? false,
        ],
    );
}

describe('GrantedDiscountReadService.forOrder (real Postgres)', () => {
    it('answers an empty list when the order has no facts', async () => {
        await shipment('s1');
        expect(await service.forOrder(asUser(100), '1')).toEqual([]);
    });

    it('returns the own facts in minor units with document, product name and sku', async () => {
        await shipment('s1', { number: '5001' });
        await fact({ doc: 's1', amount: 12.34 });
        const [s] = await service.forOrder(asUser(100), '1');
        expect(s).toMatchObject({ documentNumber: '5001', currencyCode: 'RUB' });
        expect(s.items).toEqual([
            { productId: '1', productName: 'Product 1', sku: 'SKU-1', amountMinor: 1234 },
        ]);
    });

    it('never gives one customer the facts of another counterparty order', async () => {
        await shipment('s1');
        await fact({ doc: 's1', amount: 10 });
        expect(await service.forOrder(asUser(200), '1')).toEqual([]);
        expect(await service.forOrder(asUser(999), '1')).toEqual([]);
        expect(await service.forOrder(asUser(100), '2')).toEqual([]);
        expect(await service.forOrder(asUser(100), '404')).toEqual([]);
    });

    it('ignores a fact of another counterparty that carries the same order id', async () => {
        await shipment('s1');
        await fact({ doc: 's1', amount: 10, counterparty: 'cp-b' });
        expect(await service.forOrder(asUser(100), '1')).toEqual([]);
    });

    it('groups several shipments by document in date order', async () => {
        await shipment('s2', { number: '2', date: '2026-12-05T10:00:00Z' });
        await shipment('s1', { number: '1', date: '2026-12-01T10:00:00Z' });
        await fact({ doc: 's2', amount: 3 });
        await fact({ doc: 's1', amount: 1 });
        await fact({ doc: 's1', product: 'prod-2', amount: 2 });
        const shipments = await service.forOrder(asUser(100), '1');
        expect(shipments.map(s => s.documentNumber)).toEqual(['1', '2']);
        expect(shipments[0].items.map(i => i.amountMinor)).toEqual([100, 200]);
    });

    it('sums the same product from two order lines within one shipment', async () => {
        await shipment('s1');
        await fact({ doc: 's1', amount: 1.1 });
        await fact({ doc: 's1', amount: 2.2 });
        const [s] = await service.forOrder(asUser(100), '1');
        expect(s.items).toHaveLength(1);
        expect(s.items[0].amountMinor).toBe(330);
    });

    it('skips tombstoned facts and shipments not reflected in accounting', async () => {
        await shipment('s-unposted', { posted: false });
        await shipment('s-marked', { marked: true });
        await shipment('s-deleted', { deleted: true });
        await shipment('s-ok');
        for (const doc of ['s-unposted', 's-marked', 's-deleted']) await fact({ doc, amount: 5 });
        await fact({ doc: 's-ok', amount: 7, deleted: true });
        await fact({ doc: 's-ok', product: 'prod-2', amount: 9 });
        const shipments = await service.forOrder(asUser(100), '1');
        expect(shipments).toHaveLength(1);
        expect(shipments[0].items.map(i => i.amountMinor)).toEqual([900]);
    });

    it('never exposes the condition, including a manual manager discount', async () => {
        await shipment('s1');
        await fact({ doc: 's1', amount: 4, condition: 'РучнаяСкидка' });
        const shipments = await service.forOrder(asUser(100), '1');
        expect(shipments).toHaveLength(1);
        expect(JSON.stringify(shipments)).not.toContain('РучнаяСкидка');
    });

    it('uses the caller language for the product name', async () => {
        await shipment('s1');
        await fact({ doc: 's1', amount: 1 });
        const ru = { activeUserId: 100, languageCode: 'ru' } as unknown as RequestContext;
        const [s] = await service.forOrder(ru, '1');
        expect(s.items[0].productName).toBe('Товар 1');
    });

    it('answers nothing for an order without an ERP id', async () => {
        await shipment('s1');
        await fact({ doc: 's1', amount: 1, order: null });
        expect(await service.forOrder(asUser(100), '3')).toEqual([]);
    });

    it('fails explicitly instead of truncating past the per-order cap', async () => {
        await shipment('s1');
        for (let i = 0; i <= MAX_GRANTED_DISCOUNT_FACTS_PER_ORDER; i++) {
            await fact({ doc: 's1', amount: 1 });
        }
        await expect(service.forOrder(asUser(100), '1')).rejects.toThrow();
    });
});
