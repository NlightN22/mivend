import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { Order, type RequestContext, type TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CartBenefitsService } from '../../cart-benefits.service';
import { ClientTermsReadService } from '../../client-terms-read.service';
import { OrderDiscountService } from '../../order-discount.service';
import {
    CATALOG_ENTITIES,
    CatalogRule,
    PLAIN_CTX,
    WHOLESALE,
    buildCatalogServices,
    catalogConnection,
    createCatalogTables,
    grants,
    seedCatalog,
} from './catalog-pricing-harness';
import { TestRegistryEntry } from './discount-registry-harness';
import { stubQualifyingLines } from '../stock-stub';

const { schema, extra } = testSchemaOptions('order_benefits_staff');
let ds: DataSource;
let benefits: CartBenefitsService;
let current: Order | null;

const day = 86_400_000;
const ME = 1;
const STAFF_CTX = { languageCode: 'en' } as unknown as RequestContext;

function orderOf(
    state: string,
    customerId: number,
    lines: Array<[variantId: number, quantity: number]>,
    counterpartyId?: string,
): Order {
    return {
        id: 500,
        state,
        customerId,
        customFields: { counterpartyId },
        totalWithTax: 0,
        lines: lines.map(([variantId, quantity], i) => ({
            id: 100 + i,
            productVariantId: variantId,
            quantity,
            listPrice: 10_000 + variantId,
            linePriceWithTax: (10_000 + variantId) * quantity,
            customFields: {},
        })),
    } as unknown as Order;
}

async function rule(percent: number, minWeightKg: number): Promise<void> {
    await ds.getRepository(CatalogRule).save({
        erpId: `rule-${percent}`,
        priceTypeCode: WHOLESALE,
        facetCode: 'category',
        facetValueCode: 'cat-b',
        percent,
        minWeightKg,
        validFrom: new Date(Date.now() - day),
        validTo: new Date(Date.now() + day),
    });
}

beforeAll(async () => {
    await createTestSchema(schema);
    ds = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [...CATALOG_ENTITIES, TestRegistryEntry],
        synchronize: true,
    });
    await ds.initialize();
    await createCatalogTables(ds);
    await ds.query(`ALTER TABLE customer ADD "deletedAt" timestamp`);
    await ds.query(`
        CREATE TABLE "order" (id int PRIMARY KEY, "customerId" int, "customFieldsCounterpartyid" varchar);
        CREATE TABLE order_line (id int PRIMARY KEY, "orderId" int);
        CREATE TABLE price_decision_trace (id serial PRIMARY KEY, "orderId" int, "orderLineId" int,
            "confirmationNo" int, kind varchar, "ruleId" varchar, percent double precision);
        CREATE TABLE marketing_activity (id serial PRIMARY KEY, "registryEntryId" int, scope varchar,
            "publishedToClient" boolean, budget bigint);
        CREATE VIEW marketing_activity_mechanic AS SELECT id AS "activityId", "registryEntryId", 0 AS position FROM marketing_activity;
        CREATE TABLE marketing_budget_consumption ("activityId" int, "orderId" int, amount bigint,
            status varchar)`);
    const base = catalogConnection(ds);
    const connection = {
        ...base,
        getRepository: (ctx: RequestContext, entity: unknown) =>
            entity === Order
                ? { findOne: async () => current }
                : base.getRepository(ctx, entity as never),
    } as unknown as TransactionalConnection;
    const services = buildCatalogServices(ds, connection);
    benefits = new CartBenefitsService(
        connection,
        { getActiveOrder: async () => current ?? undefined } as never,
        new OrderDiscountService(services.resolution),
        services.resolution,
        new ClientTermsReadService(connection),
        stubQualifyingLines(),
    );
});

beforeEach(async () => {
    await seedCatalog(ds, 4);
    await ds.query(
        'TRUNCATE discount_rule, discount_registry_entry, marketing_activity, "order", order_line, price_decision_trace RESTART IDENTITY CASCADE',
    );
    grants.length = 0;
    current = null;
});

afterAll(async () => {
    await ds.destroy();
    await dropTestSchema(schema);
});

describe('staff read of order benefits (real Postgres)', () => {
    it('prices a draft order exactly as the customer sees the same cart', async () => {
        await rule(8, 10);
        for (const state of ['AddingItems', 'Draft']) {
            current = orderOf(state, ME, [[1, 2]]);
            const asStaff = await benefits.forStaffOrder(STAFF_CTX, 500);
            const { lines, ...shared } = asStaff;
            expect(shared).toEqual(await benefits.forActiveOrder(PLAIN_CTX(ME)));
            expect(lines).toEqual([{ orderLineId: '100', orderedQuantity: 2, securedQuantity: 2 }]);
            expect(asStaff.next).toEqual([{ orderLineId: '100', addQuantity: 3, percent: 8 }]);
        }
        current = orderOf('Draft', ME, [[1, 5]]);
        expect(await benefits.forStaffOrder(STAFF_CTX, 500)).toEqual({
            applied: [expect.objectContaining({ sourceKind: 'volume', percent: 8, lineCount: 1 })],
            next: [],
            lines: [{ orderLineId: '100', orderedQuantity: 5, securedQuantity: 5 }],
        });
    });

    it('lists the stored decisions of a placed order like the customer read and has no next steps', async () => {
        await ds.query(`INSERT INTO "order" VALUES (500, ${ME}, NULL)`);
        await ds.query(`INSERT INTO order_line VALUES (11, 500), (12, 500)`);
        await ds.query(
            `INSERT INTO price_decision_trace ("orderId", "orderLineId", "confirmationNo", kind, "ruleId", percent)
             VALUES (500, 11, 1, 'ladder', 'old', 30), (500, 11, 2, 'ladder', 'x', 9), (500, 12, 1, 'ladder', 'x', 9)`,
        );
        current = orderOf('PaymentSettled', ME, [[1, 2]]);

        const asStaff = await benefits.forStaffOrder(STAFF_CTX, 500);

        expect(asStaff.next).toEqual([]);
        expect(asStaff.applied).toEqual(await benefits.forOrder(PLAIN_CTX(ME), '500'));
        expect(asStaff.applied.map(b => [b.percent, b.lineCount])).toEqual([[9, 2]]);
    });

    it('answers empty for a missing order or an order of no counterparty', async () => {
        expect(await benefits.forStaffOrder(STAFF_CTX, 500)).toEqual({
            applied: [],
            next: [],
            lines: [],
        });
        await ds.query(`UPDATE customer SET "customFieldsCounterpartyid" = NULL WHERE id = 1`);
        current = orderOf('Draft', ME, [[1, 2]]);
        expect(await benefits.forStaffOrder(STAFF_CTX, 500)).toEqual({
            applied: [],
            next: [],
            lines: [],
        });
    });
});
