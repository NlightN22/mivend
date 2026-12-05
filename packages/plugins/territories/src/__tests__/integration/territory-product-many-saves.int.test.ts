import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, type ProductRuleInput } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: rules saved over and over stay readable, for territory ranges and the controlled range.
let f: Fixture;
let territory: number;
let channel: number;
const DAY = '2026-01-01';

const fifty = (shift: number): ProductRuleInput[] =>
    Array.from({ length: 50 }, (_, i) => ({
        exclude: false,
        validTo: null,
        filter: { manufacturerIds: [i + 1 + shift] },
    }));
const rows = async (table: string): Promise<number> =>
    (await f.dataSource.query(`SELECT count(*)::int AS total FROM ${table}`))[0].total;

beforeAll(async () => {
    f = await createFixture('territories_product_many_saves');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 460000, false)`,
    );
    channel = Number((await f.channel('b2b')).id);
    territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    await f.product('Bolt M8', 1);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('many saves of product rules', { timeout: 180_000 }, () => {
    it('inserts nothing when territory rules are saved unchanged', async () => {
        for (let save = 0; save < 45; save += 1) {
            await f.productRules.set(f.ctx, territory, fifty(0), DAY);
        }
        expect(await rows('territory_product_rule')).toBe(50);
    });

    it('keeps a territory readable after more changed saves than one read may load', async () => {
        for (let save = 0; save < 45; save += 1) {
            await f.productRules.set(f.ctx, territory, fifty(save * 100), DAY);
        }
        expect(await rows('territory_product_rule')).toBeGreaterThan(2_000);
        expect(await f.productRules.list(f.ctx, territory, false)).toHaveLength(50);
        expect(await f.productRules.list(f.ctx, territory, true)).toHaveLength(50);
        const preview = await f.productRules.preview(f.ctx, territory, fifty(0), DAY);
        expect(preview.effectiveProducts).toBe(1);
        expect(await f.productRules.set(f.ctx, territory, fifty(0), DAY)).toHaveLength(50);
    });

    it('keeps a controlled range readable the same way', async () => {
        for (let save = 0; save < 45; save += 1) {
            await f.controlRules.set(f.ctx, channel, fifty(save * 100), DAY);
        }
        expect(await rows('territory_product_control_rule')).toBeGreaterThan(2_000);
        expect(await f.controlRules.list(f.ctx, channel, false)).toHaveLength(50);
        expect(await f.controlRules.set(f.ctx, channel, fifty(0), DAY)).toHaveLength(50);
    });
});
