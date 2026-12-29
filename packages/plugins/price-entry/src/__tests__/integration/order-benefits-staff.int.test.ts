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
import { OrderLineLadderTraceService } from '../../order-line-ladder-trace.service';
import {
    CATALOG_ENTITIES,
    CatalogProduct,
    CatalogRule,
    PLAIN_CTX,
    WHOLESALE,
    buildCatalogServices,
    catalogConnection,
    createCatalogTables,
    grants,
    seedCatalog,
} from './catalog-pricing-harness';
import { resetSetupTables } from './discount-setup-harness';
import { TestManufacturer } from './variant-relations-harness';
import { TestRegistryEntry } from './discount-registry-harness';
import { stubQualifyingLines } from '../stock-stub';

const { schema, extra } = testSchemaOptions('order_benefits_staff');
let ds: DataSource;
let benefits: CartBenefitsService;
let ladderTrace: OrderLineLadderTraceService;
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

const MAKER = '9e4da5d4-1dc3-11e2-9219-f46d0490adee';

async function seedMakerLadder(ruleMaker: string): Promise<void> {
    const type = 'region-ladder';
    await resetSetupTables(ds);
    await ds.query(`INSERT INTO price_type (code, "externalId") VALUES ('${type}', 'pt-region')`);
    await ds.query(
        `INSERT INTO partner ("priceTypeId") SELECT id FROM price_type WHERE code = '${type}'`,
    );
    await ds.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId") SELECT id, '2' FROM partner`,
    );
    await ds.query(
        `INSERT INTO product_variant_price_entry ("productExternalId", "priceTypeCode", price)
         SELECT "customFieldsExternalid", '${type}', 279830 FROM product WHERE id = 1`,
    );
    const manufacturer = await ds
        .getRepository(TestManufacturer)
        .save({ externalId: MAKER, name: 'M' });
    await ds
        .getRepository(CatalogProduct)
        .save({ id: 1, customFields: { externalId: 'erp-1', manufacturer } });
    await ds.query(`UPDATE product_variant SET "customFieldsUnitweightkg" = 4 WHERE id = 1`);
    const rungs: Array<[number, number]> = [
        [200, 6],
        [120, 5],
        [50, 4],
        [20, 3],
        [10, 2],
    ];
    let root: CatalogRule | null = null;
    for (const [kg, percent] of rungs) {
        const saved: CatalogRule = await ds.getRepository(CatalogRule).save({
            erpId: `ladder-${kg}`,
            priceTypeCode: type,
            facetCode: 'manufacturer',
            facetValueCode: ruleMaker,
            percent,
            minWeightKg: kg,
            validFrom: new Date(Date.now() - day),
            validTo: new Date(Date.now() + 30 * day),
        });
        root ??= saved;
    }
    grants.push({ discountRuleId: String(root!.id), scopeType: 'all', counterparties: [] });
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
    ladderTrace = new OrderLineLadderTraceService(
        connection,
        new OrderDiscountService(services.resolution),
        services.resolution,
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

    it('applies a manufacturer weight ladder of a price type that comes from the partner', async () => {
        await seedMakerLadder(MAKER);
        current = orderOf('AddingItems', 2, [[1, 13]]);

        const result = await benefits.forStaffOrder(STAFF_CTX, 500);

        expect(result.lines).toEqual([
            { orderLineId: '100', orderedQuantity: 13, securedQuantity: 13 },
        ]);
        expect(result.applied.map(b => [b.percent, b.lineCount])).toEqual([[4, 1]]);
    });

    it('traces the inputs and the weighed rungs of a draft line for staff', async () => {
        await seedMakerLadder(MAKER);
        current = orderOf('AddingItems', 2, [[1, 13]]);

        const [line] = await ladderTrace.forOrder(STAFF_CTX, 500);

        expect(line).toMatchObject({
            orderLineId: '100',
            priceTypeCode: 'region-ladder',
            percent: 4,
            pieceWeightKg: 4,
            orderedQuantity: 13,
            securedQuantity: 13,
        });
        expect(line.facets).toContain(`manufacturer:${MAKER}`);
        const weighed = line.candidates.map(c => [c.percent, c.applicable, c.have, c.need]);
        expect(weighed).toEqual(
            expect.arrayContaining([
                [4, true, undefined, undefined],
                [5, false, 52, 120],
                [6, false, 52, 200],
            ]),
        );
    });

    it('shows the facets and no candidate when the rules name another manufacturer', async () => {
        await seedMakerLadder('00000000-0000-0000-0000-000000000000');
        current = orderOf('AddingItems', 2, [[1, 13]]);

        const [line] = await ladderTrace.forOrder(STAFF_CTX, 500);

        expect(line.candidates).toEqual([]);
        expect(line.percent).toBeNull();
        expect(line.facets).toContain(`manufacturer:${MAKER}`);
    });

    it('answers nothing for a placed order or a missing one', async () => {
        await seedMakerLadder(MAKER);
        current = orderOf('PaymentSettled', 2, [[1, 13]]);
        expect(await ladderTrace.forOrder(STAFF_CTX, 500)).toEqual([]);
        current = null;
        expect(await ladderTrace.forOrder(STAFF_CTX, 500)).toEqual([]);
    });
});
