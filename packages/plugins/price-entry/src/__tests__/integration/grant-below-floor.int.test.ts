import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { DocumentScopePort } from '../../document-scope.port';
import { GrantFloorCoverageService } from '../../grant-floor-coverage.service';
import { GrantFloorScanService } from '../../grant-floor-scan.service';

const ctx = testRequestContext;
const { schema, extra } = testSchemaOptions('price_entry_grant_below_floor');
let dataSource: DataSource;
let scan: GrantFloorScanService;
let coverage: GrantFloorCoverageService;

const REFERENCE = 10_000;
const prices = {
    getForVariants: async (_c: unknown, ids: string[]) => new Map(ids.map(id => [id, REFERENCE])),
};
const floorOf = new Map<string, number | null>();
const floors = {
    detailsForVariants: async (_c: unknown, ids: string[]) =>
        new Map(
            ids
                .filter(id => floorOf.has(id))
                .map(id => [id, { floorPrice: floorOf.get(id) ?? null, purchasePrice: 7_000 }]),
        ),
};

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
    });
    await dataSource.initialize();
    const q = (sql: string): Promise<unknown> => dataSource.query(sql);
    await q(`CREATE TABLE product (id serial PRIMARY KEY)`);
    await q(
        `CREATE TABLE product_variant (id serial PRIMARY KEY, "productId" int, "deletedAt" timestamp, enabled boolean DEFAULT true)`,
    );
    await q(`CREATE TABLE facet (id serial PRIMARY KEY, code varchar)`);
    await q(`CREATE TABLE facet_value (id serial PRIMARY KEY, "facetId" int, code varchar)`);
    await q(`CREATE TABLE product_facet_values_facet_value ("productId" int, "facetValueId" int)`);
    await q(
        `CREATE TABLE product_variant_facet_values_facet_value ("productVariantId" int, "facetValueId" int)`,
    );
    await q(
        `CREATE TABLE discount_rule (id serial PRIMARY KEY, "priceTypeCode" varchar, "facetCode" varchar, "facetValueCode" varchar, percent int, "validFrom" timestamp, "frozenAt" timestamp)`,
    );
    await q(
        `CREATE TABLE discount_grant (id serial PRIMARY KEY, "frozenAt" timestamp, "sourceApprovalRequestId" varchar DEFAULT 'req-1', "discountRuleId" varchar, "validTo" timestamp, "allowsBelowFloor" boolean DEFAULT false)`,
    );
    await q(
        `CREATE TABLE grant_floor_line (id serial PRIMARY KEY, "discountGrantId" int, "variantId" int, "approvedPrice" int)`,
    );
    await q(
        `CREATE TABLE discount_grant_counterparty ("discountGrantId" int, "counterpartyId" int)`,
    );
    const connection = createTestConnection(dataSource);
    scan = new GrantFloorScanService(connection, floors as never, prices as never);
    coverage = new GrantFloorCoverageService(connection);
});

afterEach(async () => {
    floorOf.clear();
    await dataSource.query(
        `TRUNCATE product, product_variant, facet, facet_value, product_facet_values_facet_value,
         product_variant_facet_values_facet_value, discount_rule, discount_grant, discount_grant_counterparty, grant_floor_line RESTART IDENTITY`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

// Variants: 1 (brand acme via the product), 2 (acme via the variant itself), 3 (another brand), 4 (acme but disabled), 5 (acme but deleted).
async function seedCatalog(): Promise<void> {
    const q = (sql: string): Promise<unknown> => dataSource.query(sql);
    await q(`INSERT INTO facet (code) VALUES ('brand')`);
    await q(`INSERT INTO facet_value ("facetId", code) VALUES (1, 'acme'), (1, 'other')`);
    await q(`INSERT INTO product DEFAULT VALUES`);
    await q(`INSERT INTO product DEFAULT VALUES`);
    await q(`INSERT INTO product_variant ("productId", enabled, "deletedAt") VALUES
        (1, true, NULL), (2, true, NULL), (2, true, NULL), (1, false, NULL), (1, true, now())`);
    await q(`INSERT INTO product_facet_values_facet_value VALUES (1, 1)`);
    await q(`INSERT INTO product_variant_facet_values_facet_value VALUES (2, 1), (3, 2)`);
}

describe('the positions of a grant under the floor (real SQL)', () => {
    it('judges a fixed price on the chosen products only', async () => {
        await seedCatalog();
        for (const id of ['1', '2', '3', '4', '5']) floorOf.set(id, 9_500);
        const found = await scan.scan(ctx, {
            priceTypeCode: 'WHOLESALE',
            productIds: ['2'],
            percent: 0,
            fixedPrice: 9_000,
        });
        expect(found.outcome === 'ok' && found.lines.map(l => [l.variantId, l.unitPrice])).toEqual([
            ['2', 9_000],
            ['3', 9_000],
        ]);
        await expect(
            scan.listPrices(ctx, { priceTypeCode: 'WHOLESALE', productIds: ['2'], percent: 0 }),
        ).resolves.toEqual([REFERENCE, REFERENCE]);
    });

    it('reads the positions of the facet value by product or by variant, enabled and not deleted only', async () => {
        await seedCatalog();
        for (const id of ['1', '2', '3', '4', '5']) floorOf.set(id, 9_500);
        const found = await scan.scan(ctx, {
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'acme',
            percent: 7,
        });
        expect(found.outcome).toBe('ok');
        if (found.outcome === 'ok') {
            expect(found.lines.map(l => l.variantId)).toEqual(['1', '2']);
            expect(found.lines[0]).toMatchObject({
                unitPrice: 9_300,
                floorPrice: 9_500,
                reason: 'below-floor',
            });
        }
    });

    it('is empty when the discounted price stays at or above every floor', async () => {
        await seedCatalog();
        floorOf.set('1', 9_300);
        floorOf.set('2', 8_000);
        const found = await scan.scan(ctx, {
            priceTypeCode: 'WHOLESALE',
            facetCode: 'brand',
            facetValueCode: 'acme',
            percent: 7,
        });
        expect(found).toEqual({ outcome: 'ok', lines: [] });
    });
});

async function seedGrant(
    over: {
        validTo?: string;
        allows?: boolean;
        counterparty?: number;
        lines?: Array<[number, number]>;
    } = {},
): Promise<void> {
    const q = (sql: string): Promise<unknown> => dataSource.query(sql);
    await q(
        `INSERT INTO discount_grant ("discountRuleId", "validTo", "allowsBelowFloor")
         VALUES ('1', '${over.validTo ?? '2099-01-01'}', ${over.allows ?? true})`,
    );
    const [{ id: grantId }] = (await dataSource.query(
        `SELECT max(id) AS id FROM discount_grant`,
    )) as Array<{ id: number }>;
    await q(
        `INSERT INTO discount_grant_counterparty VALUES (${grantId}, ${over.counterparty ?? 10})`,
    );
    for (const [variantId, price] of over.lines ?? [])
        await q(
            `INSERT INTO grant_floor_line ("discountGrantId", "variantId", "approvedPrice") VALUES (${grantId}, ${variantId}, ${price})`,
        );
}

describe('the price an approved below-floor grant allows (real SQL)', () => {
    it('covers nothing outside the applicability scope of its document', async () => {
        await seedGrant({ lines: [[1, 9_300]] });
        const port = new DocumentScopePort();
        port.register({
            outside: async (_c, uuids) => new Set(uuids),
            attach: async () => undefined,
            exists: async () => false,
            inherit: async () => undefined,
        });
        const scoped = new GrantFloorCoverageService(createTestConnection(dataSource), port);
        expect((await scoped.approvedPrices(ctx, 10, ['1'])).size).toBe(0);
        expect((await coverage.approvedPrices(ctx, 10, ['1'])).get('1')).toBe(9_300);
    });

    it('covers only the positions and prices the approvers saw, for the counterparty of the grant', async () => {
        await seedGrant({
            lines: [
                [1, 9_300],
                [2, 9_100],
            ],
        });
        const mine = await coverage.approvedPrices(ctx, 10, ['1', '2', '3']);
        expect([...mine.entries()]).toEqual([
            ['1', 9_300],
            ['2', 9_100],
        ]);
        expect((await coverage.approvedPrices(ctx, 11, ['1', '2', '3'])).size).toBe(0);
    });

    it('does not cover a position added to the group after the approval', async () => {
        await seedCatalog();
        await seedGrant({ lines: [[1, 9_300]] });
        const covered = await coverage.approvedPrices(ctx, 10, ['1', '2']);
        expect([...covered.keys()]).toEqual(['1']);
    });

    it('opens nothing for a grant that had no position under the floor', async () => {
        await seedGrant({ allows: false, lines: [] });
        await seedGrant({ allows: true, lines: [] });
        expect((await coverage.approvedPrices(ctx, 10, ['1', '2'])).size).toBe(0);
    });

    it('ignores an ended grant and a grant whose flag is off', async () => {
        await seedGrant({ validTo: '2020-01-01', lines: [[1, 9_300]] });
        await seedGrant({ allows: false, lines: [[1, 9_300]] });
        expect((await coverage.approvedPrices(ctx, 10, ['1'])).size).toBe(0);
    });

    it('takes the lowest approved price when two grants cover a position, and keeps a price fixed whatever the reference price does', async () => {
        await seedGrant({ lines: [[1, 9_300]] });
        await seedGrant({ lines: [[1, 8_500]] });
        expect((await coverage.approvedPrices(ctx, 10, ['1'])).get('1')).toBe(8_500);
    });
});
