import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: partner gaps and territory overlaps against a hand-computed fixture, scope and paging.
let f: Fixture;
let channel: number;
let p: Record<string, number>;
let partnerA: number;
let partnerB: number;
let partnerC: number;
let tA: number;
let tB: number;

const rule = (productIds: number[]): { exclude: boolean; validTo: null; filter: object } => ({
    exclude: false,
    validTo: null,
    filter: { productIds },
});

beforeAll(async () => {
    f = await createFixture('territories_gap_report');
});

beforeEach(async () => {
    await f.reset();
    f.partners.scope.all = true;
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 454000, false)`,
    );
    channel = Number((await f.channel('b2b')).id);
    await f.watch('grp-1', 'b2b');
    p = { a: await f.product('Bolt A'), b: await f.product('Bolt B'), c: await f.product('Nut C') };
    const c1 = Number((await f.counterparty(true, 'dept-1', 'grp-1', '1')).id);
    const c2 = Number((await f.counterparty(true, 'dept-1', 'grp-1', '2')).id);
    const c3 = Number((await f.counterparty(true, 'dept-1', 'grp-1', '1')).id);
    partnerA = Number((await f.partners.partner('Partner A', '1')).id);
    partnerB = Number((await f.partners.partner('Partner B', '2')).id);
    partnerC = Number((await f.partners.partner('Partner C', '1')).id);
    await f.partners.link(partnerA, c1);
    await f.partners.link(partnerB, c2);
    await f.partners.link(partnerC, c3);
    await f.controlRules.set(f.ctx, channel, [rule([p.a, p.b, p.c])], '2026-01-01');
    tA = Number((await f.territory('Territory A', 'dept-1', 'b2b', '1', 'product')).id);
    tB = Number((await f.territory('Territory B', 'dept-1', 'b2b', '1', 'product')).id);
    await f.productRules.set(f.ctx, tA, [rule([p.a, p.b])], '2026-01-01');
    await f.productRules.set(f.ctx, tB, [rule([p.b, p.c])], '2026-01-01');
    // Partner A holds products a and b through territory A; partners B and C sit in no territory.
    await f.partners.members.add(f.ctx, tA, [partnerA]);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner product gaps', () => {
    it('lists partners with uncovered range products or without a territory, per channel', async () => {
        const page = await f.gaps.partnerGaps(f.ctx, { take: 10 });
        const rows = page.items.map(i => [i.partnerName, i.uncoveredProducts, i.inTerritory]);
        expect(rows).toEqual(
            expect.arrayContaining([
                ['Partner A', 1, true],
                ['Partner B', 3, false],
                ['Partner C', 3, false],
            ]),
        );
        expect(page.totalItems).toBe(3);
    });

    it('filters, sorts and pages on the server', async () => {
        const none = await f.gaps.partnerGaps(f.ctx, { filter: { inTerritory: { eq: true } } });
        expect(none.items.map(i => i.partnerName)).toEqual(['Partner A']);
        const second = await f.gaps.partnerGaps(f.ctx, {
            sort: { partnerName: 'ASC' },
            skip: 1,
            take: 1,
        });
        expect(second).toMatchObject({ totalItems: 3 });
        expect(second.items.map(i => i.partnerName)).toEqual(['Partner B']);
    });

    it('shows only the partners inside the caller partner scope, none without one', async () => {
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['1'];
        const own = await f.gaps.partnerGaps(f.ctx, { take: 10 });
        expect(own.items.map(i => i.partnerName).sort()).toEqual(['Partner A', 'Partner C']);
        f.partners.scope.administratorIds = [];
        expect(await f.gaps.partnerGaps(f.ctx, { take: 10 })).toEqual({
            items: [],
            totalItems: 0,
        });
    });
});

describe('territory product overlaps', () => {
    it('is empty while no partner sits in two territories', async () => {
        expect(await f.gaps.overlaps(f.ctx, { take: 10 })).toEqual({ items: [], totalItems: 0 });
    });

    it('names the partner and counts the shared products of two territories holding it', async () => {
        await f.dataSource.query(
            `INSERT INTO "partner_territory_member" ("uuid", "partnerId", "territoryId", "channelId", "kind", "validFrom")
             VALUES (gen_random_uuid(), $1, $2, $3, 'primary', '2026-01-01')`,
            [partnerA, tB, channel],
        );
        const page = await f.gaps.overlaps(f.ctx, { take: 10 });
        expect(page.items).toEqual([
            expect.objectContaining({
                territoryName: 'Territory A',
                otherTerritoryName: 'Territory B',
                partners: 1,
                partnerName: 'Partner A',
                products: 1,
            }),
        ]);
        f.state.scope = { kind: 'own', administratorId: '9' };
        expect((await f.gaps.overlaps(f.ctx, { take: 10 })).totalItems).toBe(0);
        f.state.scope = { kind: 'all', administratorId: '1' };
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['2'];
        expect((await f.gaps.overlaps(f.ctx, { take: 10 })).totalItems).toBe(0);
    });
});
