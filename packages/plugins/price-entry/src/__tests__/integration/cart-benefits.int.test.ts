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
import { budgetAmounts } from '../../marketing-budget-amounts';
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
    policyRules,
    seedCatalog,
} from './catalog-pricing-harness';
import { QUANTITY_KIND, TestProduct, TestRecipient, TestSetup } from './discount-setup-harness';
import { TestRegistryEntry } from './discount-registry-harness';
import { freeStock, stubQualifyingLines } from '../stock-stub';

const { schema, extra } = testSchemaOptions('cart_benefits');
let ds: DataSource;
let benefits: CartBenefitsService;
let services: ReturnType<typeof buildCatalogServices>;
let cart: Order | null;

const day = 86_400_000;
const ME = 1;

// Variant 1 is in cat-b (weight 2 kg, wholesale price 10001), variant 2 in cat-a.
function cartOf(...lines: Array<[variantId: number, quantity: number]>): Order {
    return {
        id: 500,
        customerId: ME,
        customFields: {},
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

async function rule(over: Partial<CatalogRule>): Promise<CatalogRule> {
    return ds.getRepository(CatalogRule).save({
        erpId: `rule-${Math.random()}`,
        priceTypeCode: WHOLESALE,
        facetCode: 'category',
        facetValueCode: 'cat-b',
        percent: 8,
        validFrom: new Date(Date.now() - day),
        validTo: new Date(Date.now() + day),
        ...over,
    });
}

async function setup(counterparty: string, percent: number, quantity: number): Promise<void> {
    const saved = await ds.getRepository(TestSetup).save({
        erpId: `setup-${counterparty}-${percent}`,
        percent,
        conditionName: QUANTITY_KIND,
        conditionNumber: quantity,
        validFrom: new Date(Date.now() - day),
        validTo: new Date(Date.now() + day),
        sourceVersion: '1',
        contentHash: 'h',
    });
    await ds
        .getRepository(TestRecipient)
        .save({ setupId: saved.id, counterpartyErpId: counterparty, contractErpId: '' });
    await ds
        .getRepository(TestProduct)
        .save({ setupId: saved.id, productErpId: 'erp-1', percent: null });
}

const next = async (
    ctx: RequestContext = PLAIN_CTX(ME),
): Promise<Array<[string, number, number]>> =>
    (await benefits.forActiveOrder(ctx)).next.map(n => [n.orderLineId, n.addQuantity, n.percent]);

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
                ? { findOne: async () => cart }
                : base.getRepository(ctx, entity as never),
    } as unknown as TransactionalConnection;
    services = buildCatalogServices(ds, connection);
    benefits = new CartBenefitsService(
        connection,
        { getActiveOrder: async () => cart ?? undefined } as never,
        new OrderDiscountService(services.resolution),
        services.resolution,
        new ClientTermsReadService(connection),
        stubQualifyingLines(),
    );
});

beforeEach(async () => {
    await seedCatalog(ds, 4);
    await ds.query(
        'TRUNCATE discount_rule, discount_setup_recipient, discount_setup_product, discount_setup, discount_registry_entry, marketing_activity, "order", order_line, price_decision_trace RESTART IDENTITY CASCADE',
    );
    grants.length = 0;
    cart = cartOf([1, 2]);
    freeStock.clear();
});

afterAll(async () => {
    await ds.destroy();
    await dropTestSchema(schema);
});

describe('cart benefits: what is missing (real Postgres)', () => {
    it('offers the pieces to the next weight rung only when pricing confirms them', async () => {
        await rule({ minWeightKg: 10, percent: 8 });
        expect(await next()).toEqual([['100', 3, 8]]);
        cart = cartOf([1, 5]);
        expect(await next()).toEqual([]);
        expect((await benefits.forActiveOrder(PLAIN_CTX(ME))).applied).toEqual([
            expect.objectContaining({ sourceKind: 'volume', percent: 8, lineCount: 1 }),
        ]);
    });

    it('counts and offers only goods in stock (#514)', async () => {
        await rule({ minWeightKg: 10, percent: 8 });
        freeStock.set('1', 4);
        expect(await next()).toEqual([]);
        cart = cartOf([1, 5]);
        freeStock.set('1', 4);
        expect((await benefits.forActiveOrder(PLAIN_CTX(ME))).applied).toEqual([]);
        freeStock.set('1', 5);
        expect((await benefits.forActiveOrder(PLAIN_CTX(ME))).applied).toEqual([
            expect.objectContaining({ percent: 8 }),
        ]);
    });

    it('stacks only the steps whose threshold the goods in stock reach (#514, #482)', async () => {
        await rule({ minWeightKg: 10, percent: 8 });
        await setup('cp-1', 4, 1);
        cart = cartOf([1, 5]);
        const unit = async (): Promise<number> =>
            (
                await services.resolution.resolve(PLAIN_CTX(ME), '1', {
                    order: cart!,
                    quantity: 5,
                    lineId: '100',
                })
            ).customerPrice!;
        const alone = await unit();
        Object.assign(policyRules, {
            stacking: {
                order: ['special-terms', 'marketing', 'operative'],
                policy: { number: '0000000001', version: 1 },
            },
        });
        try {
            freeStock.set('1', 5);
            const stacked = await unit();
            freeStock.set('1', 4);
            const short = await unit();
            expect(stacked).toBeLessThan(alone);
            expect(short).toBeGreaterThan(alone);
            // Below the weight rung only the own setup is left: 4 % off, against 8 % on top of it in stock.
            expect(Math.abs(stacked - short * 0.92)).toBeLessThanOrEqual(1);
        } finally {
            delete policyRules.stacking;
        }
    });

    it('charges a budget only for a step the goods in stock reach, on the whole line (#487, #514)', async () => {
        await rule({ erpId: 'portal-weight', minWeightKg: 10, percent: 8 });
        cart = cartOf([1, 8]);
        const discounts = new OrderDiscountService(services.resolution);
        const charged = async (): Promise<[Array<[string, number]>, number]> => {
            const traces = await discounts.traceFor(PLAIN_CTX(ME), cart!);
            const { basePrice, customerPrice } = traces.get('100')!;
            return [[...budgetAmounts(cart!, traces)], (basePrice - customerPrice) * 8];
        };

        freeStock.set('1', 5);
        const [booked, given] = await charged();
        expect(given).toBeGreaterThan(0);
        expect(booked).toEqual([['portal-weight', given]]);

        freeStock.set('1', 4);
        expect((await charged())[0]).toEqual([]);
    });

    it('does not offer a rung that is no better than the discount in force', async () => {
        await rule({ percent: 9 });
        await rule({ minWeightKg: 10, percent: 8 });
        expect(await next()).toEqual([]);
    });

    it('offers promo and own setup quantity thresholds, taking the nearest one', async () => {
        await rule({
            facetCode: null,
            facetValueCode: null,
            priceTypeCode: 'no-price-type',
            percent: 6,
            triggerProductErpId: 'erp-1',
            triggerQuantity: 10,
        });
        expect(await next()).toEqual([['100', 8, 6]]);
        await setup('cp-1', 4, 5);
        expect(await next()).toEqual([['100', 3, 4]]);
    });

    it('never offers a setup issued to another counterparty, nor a markup', async () => {
        await setup('cp-2', 15, 5);
        await setup('cp-1', -10, 4);
        expect(await next()).toEqual([]);
    });

    it('never offers or lists the rung of a grant of another counterparty', async () => {
        const foreign = await rule({ minWeightKg: 6, percent: 20 });
        grants.push({
            discountRuleId: String(foreign.id),
            scopeType: 'customer',
            counterparties: [{ id: '2' }],
        });
        expect(await next()).toEqual([]);
        expect(await services.resolution.resolveTiers(PLAIN_CTX(ME), '1')).toEqual([]);
        expect(await services.resolution.resolveTiers(PLAIN_CTX(2), '1')).toEqual([]);

        await rule({ minWeightKg: 10, percent: 8 });
        expect(await next()).toEqual([['100', 3, 8]]);
        expect(
            (await services.resolution.resolveTiers(PLAIN_CTX(ME), '1')).map(t => t.percent),
        ).toEqual([8]);

        grants[0].counterparties = [{ id: '1' }];
        expect(
            (await services.resolution.resolveTiers(PLAIN_CTX(ME), '1')).map(t => t.percent),
        ).toEqual([20, 8]);
        expect(await next()).toEqual([]);
        await ds.getRepository(TestRegistryEntry).save({
            number: '3000002',
            title: 'Own rung',
            priceTypeCode: WHOLESALE,
            status: 'materialized',
            publishedToClient: true,
            percent: 20,
            validFrom: new Date(Date.now() - day),
            validTo: new Date(Date.now() + day),
            counterpartyIds: ['1'],
            ruleErpId: String(foreign.erpId),
        });
        expect(await next()).toEqual([['100', 1, 20]]);
    });

    it('hints at a grant rung only once its terms are published to the customer', async () => {
        const own = await rule({ minWeightKg: 10, percent: 8 });
        grants.push({
            discountRuleId: String(own.id),
            scopeType: 'customer',
            counterparties: [{ id: '1' }],
        });
        expect(await next()).toEqual([]);
        const entry = await ds.getRepository(TestRegistryEntry).save({
            number: '3000001',
            title: 'Own term',
            priceTypeCode: WHOLESALE,
            status: 'materialized',
            publishedToClient: false,
            percent: 8,
            validFrom: new Date(Date.now() - day),
            validTo: new Date(Date.now() + day),
            counterpartyIds: ['1'],
            ruleErpId: String(own.erpId),
        });
        expect(await next()).toEqual([]);
        await ds.getRepository(TestRegistryEntry).update(entry.id, { publishedToClient: true });
        expect(await next()).toEqual([['100', 3, 8]]);

        // A marketing activity is shown by its own flag, not by the flag of its registry row.
        await ds.query(
            `INSERT INTO marketing_activity ("registryEntryId", scope, "publishedToClient") VALUES ($1, 'all', false)`,
            [entry.id],
        );
        expect(await next()).toEqual([]);
        await ds.query(`UPDATE marketing_activity SET "publishedToClient" = true`);
        expect(await next()).toEqual([['100', 3, 8]]);
    });

    it('answers nothing without a login or a cart', async () => {
        await rule({ minWeightKg: 10 });
        expect(await benefits.forActiveOrder(PLAIN_CTX(undefined))).toEqual({
            applied: [],
            next: [],
        });
        cart = null;
        expect(await benefits.forActiveOrder(PLAIN_CTX(ME))).toEqual({ applied: [], next: [] });
    });
});

describe('order benefits (real Postgres)', () => {
    async function placed(orderId: number, customerId: number): Promise<void> {
        await ds.query(`INSERT INTO "order" VALUES ($1, $2, NULL)`, [orderId, customerId]);
    }

    async function decision(
        orderId: number,
        lineId: number,
        kind: string,
        ruleId: string,
        percent: number,
        confirmationNo = 1,
    ): Promise<void> {
        await ds.query(`INSERT INTO order_line VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
            lineId,
            orderId,
        ]);
        await ds.query(
            `INSERT INTO price_decision_trace ("orderId", "orderLineId", "confirmationNo", kind, "ruleId", percent)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [orderId, lineId, confirmationNo, kind, ruleId, percent],
        );
    }

    async function published(
        ruleErpId: string,
        counterparty: string,
        shown: boolean,
    ): Promise<void> {
        await ds.getRepository(TestRegistryEntry).save({
            number: `30000${ruleErpId.length}${counterparty}`,
            title: `Term ${ruleErpId}`,
            priceTypeCode: WHOLESALE,
            status: 'materialized',
            publishedToClient: shown,
            percent: 7,
            validFrom: new Date(Date.now() - day),
            validTo: new Date(Date.now() + day),
            counterpartyIds: [counterparty],
            ruleErpId,
        });
    }

    it('groups the latest stored winners, names only published own terms, leaves out markups and list prices', async () => {
        await placed(1, ME);
        await published('shown', '1', true);
        await published('hidden-rule', '1', false);
        await decision(1, 11, 'ladder', 'old', 30, 1);
        await decision(1, 11, 'grant', 'shown', 7, 2);
        await decision(1, 12, 'grant', 'shown', 7, 2);
        await decision(1, 13, 'grant', 'hidden-rule', 5);
        await decision(1, 14, 'setup', 'markup', -10);
        await decision(1, 15, 'none', 'none', 0);

        const result = await benefits.forOrder(PLAIN_CTX(ME), '1');

        expect(result.map(b => [b.sourceKind, b.sourceTitle, b.percent, b.lineCount])).toEqual([
            ['personal', 'Term shown', 7, 2],
            ['personal', null, 5, 1],
        ]);
    });

    it('answers empty for a foreign order, a stranger to any counterparty and hostile ids', async () => {
        await placed(2, 2);
        await decision(2, 21, 'ladder', 'x', 9);
        expect(await benefits.forOrder(PLAIN_CTX(ME), '2')).toEqual([]);
        expect(await benefits.forOrder(PLAIN_CTX(undefined), '2')).toEqual([]);
        for (const id of ['0', '-2', '2 OR 1=1', '2\'; DROP TABLE "order"; --', '99999999999', ''])
            expect(await benefits.forOrder(PLAIN_CTX(2), id)).toEqual([]);
        expect(await benefits.forOrder(PLAIN_CTX(2), '2')).toHaveLength(1);
    });
});
