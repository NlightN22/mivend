import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { GrantBenefitService } from '../../grant-benefit.service';
import {
    buildCatalogServices,
    CATALOG_ENTITIES,
    CatalogRule,
    createBudgetTables,
    createCatalogTables,
    grants,
    RETAIL,
    seedCatalog,
    WHOLESALE,
    type CatalogServices,
} from './catalog-pricing-harness';

const { schema, extra } = testSchemaOptions('price_entry_benefit');
let dataSource: DataSource;
let services: CatalogServices;
let ids: string[];

const viewer = (userId: number): RequestContext =>
    ({
        languageCode: 'en',
        activeUserId: userId,
        currencyCode: 'RUB',
    }) as unknown as RequestContext;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: CATALOG_ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await createCatalogTables(dataSource);
    await createBudgetTables(dataSource);
    services = buildCatalogServices(dataSource);
});

beforeEach(async () => {
    ids = await seedCatalog(dataSource, 3);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

// Variant 1 is product 1: list 10001 wholesale, 12001 retail; customer 1 buys wholesale.
async function terms(rule: Partial<CatalogRule>, counterpartyId = '1'): Promise<void> {
    const saved = await dataSource.getRepository(CatalogRule).save({
        erpId: 'portal-terms',
        priceTypeCode: RETAIL,
        facetCode: null,
        facetValueCode: null,
        percent: 0,
        validFrom: new Date(Date.now() - 86_400_000),
        validTo: new Date(Date.now() + 86_400_000),
        ...rule,
    });
    grants.push({
        discountRuleId: String(saved.id),
        scopeType: 'customer',
        counterparties: [{ id: counterpartyId }],
    });
}

const fixed = (price: number, productIds: string[] = ['1']): Partial<CatalogRule> => ({
    benefitType: 'fixed-price',
    fixedPrice: price,
    currencyCode: 'RUB',
    productIds,
});

const priceOf = async (userId: number, variant = 0): Promise<number | null> =>
    (await services.resolution.resolve(viewer(userId), ids[variant])).customerPrice;

describe('price benefits over real rules', () => {
    it('charges the fixed price on the chosen product, to the named counterparty only', async () => {
        const before = [await priceOf(1, 1), await priceOf(2)];
        await terms(fixed(5_000));
        expect(await priceOf(1)).toBe(5_000);
        expect([await priceOf(1, 1), await priceOf(2)]).toEqual(before);
    });

    it('competes with the percent discounts and never raises the price', async () => {
        const before = await priceOf(1);
        await terms(fixed(50_000));
        expect(await priceOf(1)).toBe(before);
    });

    it('raises the price by a markup for its named counterparty only, within its price type', async () => {
        const before = [await priceOf(1), await priceOf(2)];
        const markup = { benefitType: 'markup', percent: -10, priceTypeCode: WHOLESALE } as const;
        await terms(markup, '2');
        expect(await priceOf(1)).toBe(before[0]);
        await terms({ ...markup, erpId: 'portal-markup' });
        const raised = await services.resolution.resolve(viewer(1), ids[0]);
        expect(raised).toEqual({ customerPrice: 11_001, compareAtPrice: null });
        const card = await services.catalog.get(viewer(1), ids[0]);
        expect(card.price).toEqual(raised);
    });

    it('applies a markup of another price type or without a customer grant to nobody', async () => {
        const before = await priceOf(1);
        await terms({ benefitType: 'markup', percent: -10, priceTypeCode: RETAIL });
        await dataSource.getRepository(CatalogRule).save({
            erpId: 'portal-ungranted',
            priceTypeCode: WHOLESALE,
            facetCode: null,
            facetValueCode: null,
            benefitType: 'markup',
            percent: -10,
            validFrom: new Date(Date.now() - 86_400_000),
            validTo: new Date(Date.now() + 86_400_000),
        });
        expect(await priceOf(1)).toBe(before);
    });

    it('takes a final discount off the named list for a customer of another price type', async () => {
        await terms({ benefitType: 'final-discount', percent: 50 });
        expect(await priceOf(1)).toBe(6_001);
        const own = await services.resolution.resolveTiers(viewer(1), ids[0]);
        expect(own.map(tier => tier.percent)).not.toContain(50);
    });

    it('never prices from the purchase list or, for a final discount, a confidential one', async () => {
        const benefits = new GrantBenefitService(services.connection, {} as never);
        const check = (benefitType: string, priceTypeCode: string) =>
            benefits.assertPriceList(viewer(1), { benefitType, priceTypeCode } as never);
        await expect(check('final-discount', RETAIL)).resolves.toBeUndefined();
        await expect(check('final-discount', "x' OR '1'='1")).rejects.toThrow(/price list/);
        await dataSource.query(
            `UPDATE price_type SET visibility = 'confidential' WHERE code = $1`,
            [RETAIL],
        );
        await expect(check('final-discount', RETAIL)).rejects.toThrow(/price list/);
        await expect(check('fixed-price', RETAIL)).resolves.toBeUndefined();
        await dataSource.query(`UPDATE price_type SET "isPurchase" = true WHERE code = $1`, [
            RETAIL,
        ]);
        await expect(check('fixed-price', RETAIL)).rejects.toThrow(/price list/);
    });

    it('does not let an expired term price anything', async () => {
        const before = await priceOf(1);
        await terms({ ...fixed(5_000), validTo: new Date(Date.now() - 1_000) });
        expect(await priceOf(1)).toBe(before);
    });

    it('applies the same price to the catalog batch and keeps its percent rules apart', async () => {
        await terms({ ...fixed(5_000), priceTypeCode: WHOLESALE });
        const card = await services.catalog.get(viewer(1), ids[0]);
        expect(card.price).toEqual({ customerPrice: 5_000, compareAtPrice: 10_001 });
    });
});
