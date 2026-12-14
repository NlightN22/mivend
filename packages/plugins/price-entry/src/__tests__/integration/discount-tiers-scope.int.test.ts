import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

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

const { schema, extra } = testSchemaOptions('tiers_scope');
const day = 86_400_000;
let ds: DataSource;
let services: ReturnType<typeof buildCatalogServices>;

async function rule(percent: number, minWeightKg: number): Promise<CatalogRule> {
    return ds.getRepository(CatalogRule).save({
        erpId: `rule-${percent}-${minWeightKg}`,
        priceTypeCode: WHOLESALE,
        facetCode: 'category',
        facetValueCode: 'cat-b',
        percent,
        minWeightKg,
        validFrom: new Date(Date.now() - day),
        validTo: new Date(Date.now() + day),
    });
}

const tiers = async (customerId: number): Promise<number[]> =>
    (await services.resolution.resolveTiers(PLAIN_CTX(customerId), '1')).map(t => t.percent);

beforeAll(async () => {
    await createTestSchema(schema);
    ds = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: CATALOG_ENTITIES,
        synchronize: true,
    });
    await ds.initialize();
    await createCatalogTables(ds);
    await ds.query(`ALTER TABLE customer ADD "deletedAt" timestamp`);
    services = buildCatalogServices(ds, catalogConnection(ds));
});

beforeEach(async () => {
    await seedCatalog(ds, 4);
    await ds.query('TRUNCATE discount_rule RESTART IDENTITY CASCADE');
    grants.length = 0;
});

afterAll(async () => {
    await ds.destroy();
    await dropTestSchema(schema);
});

describe('discount tiers and granted rules (real Postgres)', () => {
    it('lists the step of a grant only to the counterparty it was issued to', async () => {
        await rule(8, 10);
        const granted = await rule(20, 6);
        grants.push({
            discountRuleId: String(granted.id),
            scopeType: 'customer',
            counterparties: [{ id: '2' }],
        });

        expect(await tiers(1)).toEqual([8]);
        grants[0].counterparties = [{ id: '1' }];
        expect(await tiers(1)).toEqual([20, 8]);
    });
});
