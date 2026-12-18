import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { reductionRefusal } from '../../discount-reduction.rule';
import { LineDiscountService, type LineDiscount } from '../../line-discount.service';
import { selectManualDiscounts } from '../../manual-discount-select';

vi.mock('../../promo-product-lookup', () => ({ getProductErpId: async () => 'p1' }));

// A 12% rule applied at order setup: the line carries the rule price, the base price lives only in the decision.
const BASE = 1264410;
const RULE = 1112681;

const ctx = testRequestContext;
const { schema, extra } = testSchemaOptions('price_entry_rule_reference');
let dataSource: DataSource;
let manualPrice: number | null = null;

const line = (): unknown => ({
    id: 7,
    quantity: 1,
    productVariantId: 3,
    listPrice: manualPrice ?? RULE,
    listPriceIncludesTax: true,
    proratedUnitPriceWithTax: manualPrice ?? RULE,
    customFields: { manualUnitPrice: manualPrice },
    productVariant: { listPrice: 1 },
});

function service(): LineDiscountService {
    const svc = new LineDiscountService(
        createTestConnection(dataSource),
        { findOne: async () => ({ id: 1, lines: [line()] }) } as never,
        { preload: async () => undefined, resolve: async () => ({ customerPrice: RULE }) } as never,
    );
    return svc;
}

const discount = async (): Promise<LineDiscount> => (await service().forOrderId(ctx, 1))[0];

async function decision(kind: string, basePrice: number, confirmationNo: number): Promise<void> {
    await dataSource.query(
        `INSERT INTO price_decision_trace ("orderId", "orderLineId", "confirmationNo", kind, "basePrice")
         VALUES (1, 7, $1, $2, $3)`,
        [confirmationNo, kind, basePrice],
    );
}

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
    await dataSource.query(`CREATE TABLE price_decision_trace (id serial PRIMARY KEY, "orderId" int,
        "orderLineId" int, "confirmationNo" int, kind varchar, "basePrice" int)`);
});

beforeEach(async () => {
    manualPrice = null;
    await dataSource.query('TRUNCATE TABLE price_decision_trace');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('reference price of a rule-discounted line (real Postgres)', () => {
    it('measures the discount from the price before commercial rules', async () => {
        await decision('setup', BASE, 1);
        const d = await discount();
        expect(d.reference).toBe(BASE);
        expect(d.percent).toBe(12);
    });

    it('lets staff raise the price up to the reference and no further', async () => {
        await decision('setup', BASE, 1);
        const { effective: current, reference } = await discount();
        expect(reductionRefusal({ current, reference, target: BASE })).toBeNull();
        expect(reductionRefusal({ current, reference, target: BASE + 1 })).toBe('beyond-reference');
    });

    it('keeps the reference after a manual edit, from the last automatic decision', async () => {
        await decision('setup', BASE, 1);
        await decision('manual', RULE, 2);
        manualPrice = 1200000;
        expect((await discount()).reference).toBe(BASE);
    });

    it('does not count the rule discount against a manual limit', async () => {
        await decision('setup', BASE, 1);
        manualPrice = 1000000;
        const deep = await discount();
        const facts = selectManualDiscounts([deep], new Set(['7']), new Map());
        expect(facts.map(f => f.reference)).toEqual([RULE]);
        manualPrice = BASE;
        const raised = await discount();
        expect(selectManualDiscounts([raised], new Set(['7']), new Map())).toEqual([]);
    });

    it('keeps the line price as the reference without a stored decision', async () => {
        const d = await discount();
        expect(d.reference).toBe(RULE);
        expect(d.percent).toBe(0);
    });

    it('never takes a stored base below today’s reference (markup)', async () => {
        await decision('ladder', RULE - 100, 1);
        expect((await discount()).reference).toBe(RULE);
    });
});
