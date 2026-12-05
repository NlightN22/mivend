import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the control range, the uncovered counts against a hand-computed fixture, scope, paging and the lock.
let f: Fixture;
let channel: number;
let p: Record<string, number>;
let c1: number;
let c2: number;

const rule = (
    productIds: number[],
    exclude = false,
): { exclude: boolean; validTo: null; filter: { productIds: number[] } } => ({
    exclude,
    validTo: null,
    filter: { productIds },
});
const names = async (cp: number, search = ''): Promise<string[]> =>
    (
        await f.controlUncovered.products(f.ctx, {
            counterpartyId: cp,
            channelId: channel,
            search,
            take: 50,
        })
    ).items.map(item => item.name);

beforeAll(async () => {
    f = await createFixture('territories_product_control');
});

beforeEach(async () => {
    await f.reset();
    // Advisory locks are per database, not per schema: a private channel id keeps this suite off the others' locks.
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 453000, false)`,
    );
    channel = Number((await f.channel('b2b')).id);
    await f.watch('grp-1', 'b2b');
    c1 = Number((await f.counterparty(true, 'dept-1', 'grp-1', '1')).id);
    c2 = Number((await f.counterparty(true, 'dept-1', 'grp-1', '2')).id);
    await f.counterparty(false, 'dept-1', 'grp-1', '1');
    p = {
        a: await f.product('Bolt A'),
        b: await f.product('Bolt B'),
        c: await f.product('Nut C'),
        d: await f.product('Screw D'),
    };
    // c1 is served for product a by a product territory; nothing else is served.
    const territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    await f.productRules.set(f.ctx, territory, [rule([p.a])], '2026-01-01');
    await f.members.add(f.ctx, territory, [c1], '2026-01-01');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('controlled range rules', () => {
    it('rebuilds the range on every save, keeps a repeated rule and the closed history', async () => {
        await f.controlRules.set(f.ctx, channel, [rule([p.a, p.b, p.c])], '2026-01-01');
        expect(await f.controlRules.list(f.ctx, channel, false)).toHaveLength(1);
        await f.controlRules.set(
            f.ctx,
            channel,
            [rule([p.a, p.b, p.c]), rule([p.c], true)],
            '2026-06-01',
        );
        const rows: Array<{ productId: number; validTo: string | null }> = await f.dataSource.query(
            `SELECT "productId", "validTo"::text AS "validTo" FROM territory_product_control_range
             WHERE "channelId" = $1 AND "productId" = $2 ORDER BY "validFrom"`,
            [channel, p.c],
        );
        expect(rows).toEqual([{ productId: p.c, validTo: '2026-06-01' }]);
        expect(await f.controlRules.list(f.ctx, channel, true)).toHaveLength(2);
        await f.controlRules.set(f.ctx, channel, [rule([p.a, p.b, p.c])], '2026-09-01');
        const all = await f.controlRules.list(f.ctx, channel, true);
        expect(all.map(r => [r.exclude, r.validFrom, r.validTo])).toEqual([
            [false, '2026-01-01', null],
            [true, '2026-06-01', '2026-09-01'],
        ]);
    });

    it('previews the products and the uncovered pairs of a draft without saving', async () => {
        const preview = await f.controlRules.preview(f.ctx, channel, [rule([p.a, p.b])]);
        expect(preview).toMatchObject({
            effectiveProducts: 2,
            overProductsLimit: false,
            uncoveredPairs: 3,
        });
        expect(await f.controlRules.list(f.ctx, channel, false)).toEqual([]);
        const list = await f.controlRules.previewList(f.ctx, channel, [rule([p.a, p.b])], {
            take: 10,
        });
        expect(list.totalItems).toBe(2);
    });

    it('refuses an inactive channel', async () => {
        await f.channel('b2b', false);
        await expect(f.controlRules.set(f.ctx, channel, [rule([p.a])])).rejects.toThrow(
            /not active/,
        );
    });

    it('keeps one consistent range when two writers save at once', async () => {
        const results = await Promise.allSettled([
            f.controlRules.set(f.ctx, channel, [rule([p.a])], '2026-01-01'),
            f.controlRules.set(f.ctx, channel, [rule([p.b])], '2026-01-01'),
        ]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const open = await f.controlRules.list(f.ctx, channel, false);
        const live = open.filter(r => r.validTo === null);
        const ranged: Array<{ productId: number }> = await f.dataSource.query(
            `SELECT "productId" FROM territory_product_control_range WHERE "channelId" = $1 AND "validTo" IS NULL`,
            [channel],
        );
        expect(ranged).toHaveLength(1);
        expect(live.length).toBeGreaterThanOrEqual(1);
        expect([p.a, p.b]).toContain(ranged[0].productId);
    });
});

describe('uncovered pairs', () => {
    beforeEach(async () => {
        await f.controlRules.set(f.ctx, channel, [rule([p.a, p.b, p.c])], '2026-01-01');
    });

    it('counts the range products no product territory serves, per active controlled customer', async () => {
        // c1: a served, b and c not = 2; c2: all three = 3; c3 is inactive and not counted.
        expect(await f.controlUncovered.summary(f.ctx)).toEqual({
            controlledProducts: 3,
            controlledCustomers: 2,
            uncoveredPairs: 5,
            customersWithUncovered: 2,
        });
        const page = await f.controlUncovered.customers(f.ctx, { take: 10 });
        expect(page.items.map(i => [i.counterpartyId, i.uncoveredProducts])).toEqual([
            [String(c2), 3],
            [String(c1), 2],
        ]);
    });

    it('lists the uncovered products of one customer, searchable and paged', async () => {
        expect(await names(c1)).toEqual(['Bolt B', 'Nut C']);
        expect(await names(c2, 'bolt')).toEqual(['Bolt A', 'Bolt B']);
        const page = await f.controlUncovered.products(f.ctx, {
            counterpartyId: c2,
            channelId: channel,
            skip: 1,
            take: 1,
        });
        expect(page.totalItems).toBe(3);
        expect(page.items.map(i => i.name)).toEqual(['Bolt B']);
    });

    it('searches customers by name and pages them on the server', async () => {
        const [{ shortName }]: Array<{ shortName: string }> = await f.dataSource.query(
            `SELECT "shortName" FROM counterparty WHERE id = $1`,
            [c2],
        );
        const found = await f.controlUncovered.customers(f.ctx, { search: shortName, take: 10 });
        expect(found.items.map(i => i.counterpartyId)).toEqual([String(c2)]);
        const second = await f.controlUncovered.customers(f.ctx, { skip: 1, take: 1 });
        expect(second).toMatchObject({ totalItems: 2 });
        expect(second.items.map(i => i.counterpartyId)).toEqual([String(c1)]);
    });

    it('filters by channel and by the uncovered count, and sorts by name or count', async () => {
        const other = Number((await f.channel('b2c')).id);
        const inChannel = await f.controlUncovered.customers(f.ctx, {
            filter: { channelId: { in: [String(channel)] } },
            take: 10,
        });
        expect(inChannel.totalItems).toBe(2);
        const elsewhere = await f.controlUncovered.customers(f.ctx, {
            filter: { channelId: { eq: String(other) } },
            take: 10,
        });
        expect(elsewhere).toEqual({ items: [], totalItems: 0 });
        const many = await f.controlUncovered.customers(f.ctx, {
            filter: { uncovered: { gte: 3 } },
            take: 10,
        });
        expect(many.items.map(i => i.counterpartyId)).toEqual([String(c2)]);
        const byName = await f.controlUncovered.customers(f.ctx, {
            sort: { name: 'ASC' },
            take: 10,
        });
        expect(byName.items.map(i => i.counterpartyId)).toEqual([String(c1), String(c2)]);
        const byCount = await f.controlUncovered.customers(f.ctx, {
            sort: { uncovered: 'ASC' },
            take: 10,
        });
        expect(byCount.items.map(i => i.counterpartyId)).toEqual([String(c1), String(c2)]);
    });

    it('refuses a field outside the whitelist and hostile text stays a bound value', async () => {
        await expect(
            f.controlUncovered.customers(f.ctx, {
                filter: { nope: { eq: 'x' } } as never,
                take: 10,
            }),
        ).rejects.toThrow(/Unknown filter field/);
        const hostile = await f.controlUncovered.customers(f.ctx, {
            filter: { name: { contains: "'; DROP TABLE counterparty; --" } },
            take: 10,
        });
        expect(hostile.totalItems).toBe(0);
    });

    it('drops a pair once a product territory serves it, and ignores products out of the range', async () => {
        const territory = Number((await f.territory('t2', 'dept-1', 'b2b', '1', 'product')).id);
        await f.productRules.set(f.ctx, territory, [rule([p.b, p.d])], '2026-01-01');
        await f.members.add(f.ctx, territory, [c2], '2026-01-01');
        expect(await names(c2)).toEqual(['Bolt A', 'Nut C']);
        expect((await f.controlUncovered.summary(f.ctx)).uncoveredPairs).toBe(4);
    });

    it('counts a customer of a subgroup of a watched group', async () => {
        await f.dataSource.getRepository(CounterpartyGroupErp).save(
            Object.assign(new CounterpartyGroupErp(), {
                erpId: 'grp-sub',
                name: 'Sub',
                parentId: 'grp-1',
                isDeleted: false,
            }),
        );
        await f.counterparty(true, 'dept-1', 'grp-sub', '2');
        expect((await f.controlUncovered.summary(f.ctx)).controlledCustomers).toBe(3);
    });
});

describe('visibility', () => {
    beforeEach(async () => {
        await f.controlRules.set(f.ctx, channel, [rule([p.a, p.b, p.c])], '2026-01-01');
    });

    it('shows a head only the customers of his team, in the cards, the list and the drill-down', async () => {
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1']);
        expect(await f.controlUncovered.summary(f.ctx)).toMatchObject({
            controlledCustomers: 1,
            uncoveredPairs: 2,
        });
        const page = await f.controlUncovered.customers(f.ctx, { take: 10 });
        expect(page.items.map(i => i.counterpartyId)).toEqual([String(c1)]);
        expect(await names(c2)).toEqual([]);
        const preview = await f.controlRules.preview(f.ctx, channel, [rule([p.a, p.b])]);
        expect(preview.uncoveredPairs).toBe(1);
    });

    it('shows a manager outside any team nothing', async () => {
        f.state.scope = { kind: 'own', administratorId: '2' };
        expect(await f.controlUncovered.summary(f.ctx)).toEqual({
            controlledProducts: 0,
            controlledCustomers: 0,
            uncoveredPairs: 0,
            customersWithUncovered: 0,
        });
        expect(await f.controlUncovered.customers(f.ctx, { take: 10 })).toEqual({
            items: [],
            totalItems: 0,
        });
    });
});
