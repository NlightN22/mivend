import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DocumentScopePort } from '../../document-scope.port';
import { LookupMemo } from '../../lookup-memo';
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

const { schema, extra } = testSchemaOptions('document_scope_pricing');
const day = 86_400_000;
let ds: DataSource;
let services: ReturnType<typeof buildCatalogServices>;
// Counterparty ids the scope of request `req-scoped` leaves out, and the questions pricing asked.
let excluded: string[] = [];
let asked: string[][] = [];

async function rule(percent: number, minWeightKg: number | null): Promise<CatalogRule> {
    return ds.getRepository(CatalogRule).save({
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

async function grantOf(percent: number, request: string, minWeightKg: number | null) {
    const saved = await rule(percent, minWeightKg);
    grants.push({
        discountRuleId: String(saved.id),
        scopeType: 'all',
        counterparties: [],
        sourceApprovalRequestId: request,
    } as (typeof grants)[number]);
}

const priceOf = async (customerId: number): Promise<number | null> =>
    (await services.resolution.resolve(PLAIN_CTX(customerId), '1', undefined, {})).customerPrice;
const tiersOf = async (customerId: number): Promise<number[]> =>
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
    const port = new DocumentScopePort();
    port.register({
        outside: async (_ctx, uuids, counterparty) => {
            asked.push(uuids);
            const out = !counterparty || excluded.includes(counterparty);
            return new Set(uuids.filter(u => u === 'req-scoped' && out));
        },
        attach: async () => undefined,
        exists: async () => false,
        inherit: async () => undefined,
    });
    services = buildCatalogServices(ds, catalogConnection(ds), port);
});

beforeEach(async () => {
    await seedCatalog(ds, 4);
    await ds.query('TRUNCATE discount_rule RESTART IDENTITY CASCADE');
    grants.length = 0;
    excluded = [];
    asked = [];
});

afterAll(async () => {
    await ds.destroy();
    await dropTestSchema(schema);
});

describe('prices of a document with an applicability scope (real Postgres)', () => {
    it('gives the discount inside the scope and not outside it', async () => {
        const list = await priceOf(1);
        await grantOf(10, 'req-scoped', null);
        expect(await priceOf(1)).toBeLessThan(list as number);
        excluded = ['1'];
        expect(await priceOf(1)).toBe(list);
        // The same company-wide grant of a document without a scope prices as before.
        grants[0] = {
            ...grants[0],
            sourceApprovalRequestId: 'req-plain',
        } as (typeof grants)[number];
        expect(await priceOf(1)).toBeLessThan(list as number);
    });

    it('hides the quantity step outside the scope', async () => {
        await grantOf(20, 'req-scoped', 6);
        expect(await tiersOf(1)).toEqual([20]);
        excluded = ['1'];
        expect(await tiersOf(1)).toEqual([]);
    });

    it('asks once per document however many prices share a memo', async () => {
        await grantOf(10, 'req-scoped', null);
        const memo = new LookupMemo();
        await Promise.all(
            ['1', '2', '3', '4'].map(id =>
                services.resolution.resolve(PLAIN_CTX(1), id, undefined, { memo }),
            ),
        );
        expect(asked).toEqual([['req-scoped']]);
    });
});
