import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createCoverageFixture, type CoverageFixture } from './coverage-fixture';

const CUSTOMERS = 2_000;
const PRODUCTS = 100;
const PLANNED_PRODUCTS = 90;

// Real Postgres: 200 000 current pairs against 180 000 frozen rows stay one set-based read.
let c: CoverageFixture;
let product: number;

beforeAll(async () => {
    c = await createCoverageFixture('sales_plan_coverage_scale');
    await c.f.reset();
    product = await c.productTerritory();
    const plan = await c.approvePlan(product);
    const q = (sql: string, values: unknown[] = []): Promise<unknown> =>
        c.f.dataSource.query(sql, values);
    await q(`INSERT INTO "counterparty" ("erpId", "legalName", "shortName", "isActive")
             SELECT 's-' || n, 's-' || n, 's-' || n, true FROM generate_series(1, ${CUSTOMERS}) n`);
    await q(`INSERT INTO "partner" ("uuid", "number", "name", "status")
             SELECT gen_random_uuid(), 's' || n, 's-' || n, 'active' FROM generate_series(1, ${CUSTOMERS}) n`);
    await q(`INSERT INTO "partner_counterparty" ("partnerId", "counterpartyId", "validFrom")
             SELECT p."id", c."id", '2026-01-01' FROM "partner" p JOIN "counterparty" c ON c."erpId" = p."name"
             WHERE p."number" LIKE 's%'`);
    await q(
        `INSERT INTO "product" ("customFieldsExternalid") SELECT 'sp-' || n FROM generate_series(1, ${PRODUCTS}) n`,
    );
    await q(
        `INSERT INTO "territory_counterparty_product" ("counterpartyId", "channelId", "productId", "territoryId", "validFrom")
         SELECT cp."id", $2, p."id", $1, '2026-01-01' FROM "counterparty" cp, "product" p
         WHERE cp."erpId" LIKE 's-%' AND p."customFieldsExternalid" LIKE 'sp-%'`,
        [product, c.f.channel],
    );
    await q(
        `INSERT INTO "sales_plan_version_range" ("versionId", "partnerUuid", "productErpId", "productTerritoryId", "validFrom")
         SELECT $1, p."uuid", 'sp-' || m, $2, '2026-01-01'
         FROM "partner" p, generate_series(1, ${PLANNED_PRODUCTS}) m WHERE p."number" LIKE 's%'`,
        [plan.versionId, product],
    );
    await q(`ANALYZE`);
}, 120_000);

afterAll(async () => {
    await c.f.dataSource.destroy();
    await dropTestSchema(c.f.schema);
});

describe('product coverage cost', () => {
    it('counts and pages the outside pairs of a large territory within seconds', async () => {
        const started = Date.now();
        const summary = await c.coverage.summary(c.f.ctx, 'product');
        const page = await c.coverage.partners(c.f.ctx, 'product', { take: 25 });
        const elapsed = Date.now() - started;
        // The member of the fixture holds no slice of the synthetic set.
        expect(summary.outsidePairs).toBe(CUSTOMERS * (PRODUCTS - PLANNED_PRODUCTS));
        expect(page.totalItems).toBe(CUSTOMERS);
        expect(page.items[0].outsidePairs).toBe(PRODUCTS - PLANNED_PRODUCTS);
        process.stdout.write(`coverage of ${CUSTOMERS * PRODUCTS} pairs: ${elapsed} ms\n`);
        expect(elapsed).toBeLessThan(15_000);
    }, 60_000);
});
