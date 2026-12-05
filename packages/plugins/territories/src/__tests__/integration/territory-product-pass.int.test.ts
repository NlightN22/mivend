import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropTestSchema } from 'shared';

import { todayIso } from '../../date-rules';
import { MAX_PAIRS_PER_TERRITORY } from '../../product/product-limits';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the background rebuild of a controlled range after a reclassification, and the table size snapshot.
let f: Fixture;
let channel: number;
let bolt: number;
let nut: number;

const byName = (): Parameters<Fixture['controlRules']['set']>[2] => [
    { exclude: false, validTo: null, filter: { namePart: 'bolt' } },
];
const rename = (id: number, name: string): Promise<unknown> =>
    f.dataSource.query(`UPDATE product_translation SET name = $2 WHERE "baseId" = $1`, [id, name]);
const range = (): Promise<Array<[number, string, string | null]>> =>
    f.dataSource
        .query(
            `SELECT "productId", "validFrom"::text AS "from", "validTo"::text AS "to"
             FROM territory_product_control_range WHERE "channelId" = $1 ORDER BY "productId", "validFrom"`,
            [channel],
        )
        .then((rows: Array<{ productId: number; from: string; to: string | null }>) =>
            rows.map(r => [r.productId, r.from, r.to]),
        );

beforeAll(async () => {
    f = await createFixture('territories_product_pass');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 454000, false)`,
    );
    channel = Number((await f.channel('b2b')).id);
    bolt = await f.product('Bolt A');
    nut = await f.product('Nut B');
    await f.controlRules.set(f.ctx, channel, byName(), '2026-01-01');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('background rebuild of a controlled range', () => {
    it('applies a reclassification from today and keeps the past periods', async () => {
        await rename(bolt, 'Washer A');
        await rename(nut, 'Bolt B');
        expect(await f.controlRefresh.runAll(f.ctx)).toEqual({ changedProducts: 2, overLimit: 0 });
        const today = todayIso();
        expect(await range()).toEqual([
            [bolt, '2026-01-01', today],
            [nut, today, null],
        ]);
        expect(await f.controlRefresh.states(f.ctx)).toMatchObject([
            { status: 'ok', changedProducts: 2 },
        ]);
    });

    it('writes nothing when the rules give the saved range, also on a repeated run', async () => {
        await f.controlRefresh.runAll(f.ctx);
        await f.controlRefresh.runAll(f.ctx);
        expect(await range()).toEqual([[bolt, '2026-01-01', null]]);
        expect(await f.controlRefresh.states(f.ctx)).toMatchObject([
            { status: 'ok', changedAt: null, changedProducts: 0 },
        ]);
    });

    it('keeps a rule period that starts later', async () => {
        await f.controlRules.set(f.ctx, channel, byName(), '2099-01-01');
        await f.controlRules.set(
            f.ctx,
            channel,
            [{ exclude: false, validTo: null, filter: { namePart: 'nut' } }],
            '2099-01-01',
        );
        const before = await range();
        await f.controlRefresh.runAll(f.ctx);
        expect(await range()).toEqual(before);
    });

    it('keeps the saved range over the limit, shows it, and a save clears it', async () => {
        await f.dataSource.query(
            `WITH p AS (INSERT INTO product ("enabled") SELECT true FROM generate_series(1, 10001) RETURNING id)
             INSERT INTO product_translation ("baseId", name) SELECT id, 'Bolt x' FROM p`,
        );
        expect(await f.controlRefresh.runAll(f.ctx)).toEqual({ changedProducts: 0, overLimit: 1 });
        expect(await range()).toEqual([[bolt, '2026-01-01', null]]);
        expect(await f.controlRefresh.states(f.ctx)).toMatchObject([{ status: 'over_limit' }]);
        await f.controlRules.set(f.ctx, channel, [
            { exclude: false, validTo: null, filter: { productIds: [bolt] } },
        ]);
        expect(await f.controlRefresh.states(f.ctx)).toMatchObject([{ status: 'ok' }]);
    });

    it('counts only periods from today against the limit, in the rebuild, the preview and the save', async () => {
        await f.dataSource.query(
            `INSERT INTO territory_product_control_range ("channelId", "productId", "validFrom", "validTo")
             SELECT $1, 100000 + n, '2025-01-01', '2025-02-01' FROM generate_series(1, 10000) n`,
            [channel],
        );
        expect(await f.controlRefresh.runAll(f.ctx)).toEqual({ changedProducts: 0, overLimit: 0 });
        expect(await f.controlRules.preview(f.ctx, channel, byName())).toMatchObject({
            effectiveProducts: 1,
            overProductsLimit: false,
        });
        await expect(f.controlRules.set(f.ctx, channel, byName())).resolves.toHaveLength(1);
    });

    it('records a failure, still runs the other steps and fails the pass', async () => {
        const spy = vi.spyOn(f.ranges, 'countProducts').mockRejectedValueOnce(new Error('boom'));
        const detect = vi.spyOn(f.detection, 'runAll');
        await expect(f.coveragePass.run(f.ctx)).rejects.toThrow(/control ranges/);
        expect(detect).toHaveBeenCalled();
        expect(await f.controlRefresh.states(f.ctx)).toMatchObject([{ status: 'failed' }]);
        expect(await f.productSize.read(f.ctx)).not.toBeNull();
        spy.mockRestore();
        detect.mockRestore();
        await f.coveragePass.run(f.ctx);
        expect(await f.controlRefresh.states(f.ctx)).toMatchObject([{ status: 'ok' }]);
    });

    it('stays consistent when the pass and a rule save run at once', async () => {
        await rename(nut, 'Bolt B');
        await Promise.all([
            f.controlRefresh.runAll(f.ctx),
            f.controlRules.set(f.ctx, channel, [
                { exclude: false, validTo: null, filter: { productIds: [nut] } },
            ]),
        ]);
        const open = (await range()).filter(row => row[2] === null);
        expect(open.map(row => row[0])).toEqual([nut]);
    });
});

describe('size of the uniqueness table', () => {
    it('is empty until measured, then counts history apart from the limited pairs', async () => {
        expect(await f.productSize.read(f.ctx)).toBeNull();
        await f.productSize.measure(f.ctx);
        expect(await f.productSize.read(f.ctx)).toMatchObject({ totalRows: 0, largestPairs: 0 });
        const territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
        await f.dataSource.query(
            `INSERT INTO territory_counterparty_product
               ("counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo")
             VALUES (1, $1, $2, $3, '2020-01-01', '2020-02-01'), (1, $1, $2, $3, '2026-01-01', NULL),
                    (1, $1, $4, $3, '2026-01-01', NULL)`,
            [channel, bolt, territory, nut],
        );
        await f.productSize.measure(f.ctx);
        expect(await f.productSize.read(f.ctx)).toMatchObject({
            totalRows: 3,
            countedPairs: 2,
            largestPairs: 2,
            largestTerritoryName: 't',
            pairsLimit: MAX_PAIRS_PER_TERRITORY,
        });
        f.state.scope = { kind: 'own', administratorId: '2' };
        expect(await f.productSize.read(f.ctx)).toMatchObject({
            largestPairs: 2,
            largestTerritoryId: null,
            largestTerritoryName: null,
        });
    });
});
