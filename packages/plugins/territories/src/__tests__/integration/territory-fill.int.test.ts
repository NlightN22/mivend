import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, installCounterpartyPartnerMirror, mirrorPartnerOf } from 'shared';

import { todayIso } from '../../date-rules';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { FILL_CEILING } from '../../fill-rules';
import { MEMBER_BATCH_LIMIT } from '../../member-limits';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the preview and the confirm share one query, the taken rule is decided in SQL under the channel lock.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;

const countIn = (territoryId: number): Promise<number> =>
    f.dataSource.getRepository(PartnerTerritoryMember).countBy({ territoryId });

const seedCounterparties = (n: number): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO counterparty ("erpId", "legalName", "shortName", "isActive")
         SELECT 'bulk-' || i, 'Bulk ' || i, 'Bulk ' || i, true FROM generate_series(1, $1) i`,
        [n],
    );

// Product territories over the same manufacturer, so a counterparty may sit in only one of them.
const productTerritory = async (name: string, nth = 1): Promise<number> => {
    if (nth === 1) await f.product('oil', 10);
    const id = Number((await f.territory(name, 'dept-1', 'b2b', '1', 'product')).id);
    const rule = { exclude: false, filter: { manufacturerIds: [10] }, validTo: null };
    await f.productRules.set(f.ctx, id, [rule], '2026-01-01');
    return id;
};

beforeAll(async () => {
    f = await createFixture('territories_fill');
    await installCounterpartyPartnerMirror(f.dataSource);
});

beforeEach(async () => {
    await f.reset();
    b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
    b2bB = Number((await f.territory('b', 'dept-1', 'b2b')).id);
    b2c = Number((await f.territory('c', 'dept-1', 'b2c')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory fill by filters', () => {
    it('previews the active matches and marks those already in the channel', async () => {
        const taken = Number((await f.counterparty(true)).id);
        await f.counterparty(true);
        await f.counterparty(false);
        await f.members.add(f.ctx, b2bB, [taken], '2026-01-01');
        const preview = await f.fill.preview(f.ctx, b2bA, {}, {});
        expect(preview).toMatchObject({ totalMatching: 2, addableCount: 1, takenCount: 1 });
        expect(preview.items.filter(i => i.takenInChannel).map(i => i.id)).toEqual([String(taken)]);
        expect(await countIn(b2bA)).toBe(0);
    });

    it('marks a counterparty that sits in another channel as taken', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2c, [cp], '2026-01-01');
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).addableCount).toBe(0);
    });

    it('adds only the addable ones on confirm and leaves the taken ones where they are', async () => {
        const taken = Number((await f.counterparty(true)).id);
        await f.counterparty(true);
        await f.counterparty(true);
        await f.members.add(f.ctx, b2bB, [taken], '2026-01-01');
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 2, '2026-02-01')).toBe(2);
        expect(await countIn(b2bA)).toBe(2);
        expect(await countIn(b2bB)).toBe(1);
    });

    it('refuses a confirm when the set changed since the preview', async () => {
        await f.counterparty(true);
        await expect(f.fill.confirm(f.ctx, b2bA, {}, 2)).rejects.toThrow(/preview again/);
        expect(await countIn(b2bA)).toBe(0);
    });

    it('stays inside the caller counterparty scope', async () => {
        const visible = Number((await f.counterparty(true)).id);
        await f.counterparty(true);
        f.state.visible = [visible];
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).totalMatching).toBe(1);
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 1)).toBe(1);
    });

    it('refuses a head whose team does not lead the territory', async () => {
        f.state.scope = { kind: 'department', administratorId: '2' };
        await expect(f.fill.preview(f.ctx, b2bA, {}, {})).rejects.toThrow();
        f.state.scope = { kind: 'own', administratorId: '2' };
        await expect(f.fill.confirm(f.ctx, b2bA, {}, 0)).rejects.toThrow();
    });

    it('counts a counterparty as taken until its record has ended', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bB, [cp], '2020-01-01');
        const repo = f.dataSource.getRepository(PartnerTerritoryMember);
        const partnerId = await mirrorPartnerOf(f.dataSource, cp);
        await repo.update({ partnerId }, { validTo: '2999-03-01' });
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).addableCount).toBe(0);
        await repo.update({ partnerId }, { validTo: '2020-03-01' });
        const preview = await f.fill.preview(f.ctx, b2bA, {}, {});
        expect(preview).toMatchObject({ addableCount: 1, effectiveDate: todayIso() });
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 1)).toBe(1);
    });

    it('adds a set larger than one batch in one confirm', async () => {
        const total = MEMBER_BATCH_LIMIT + 286;
        await seedCounterparties(total);
        const preview = await f.fill.preview(f.ctx, b2bA, {}, { take: 0 });
        expect(preview).toMatchObject({ addableCount: total, fillCeiling: FILL_CEILING });
        expect(await f.fill.confirm(f.ctx, b2bA, {}, total)).toBe(total);
        expect(await countIn(b2bA)).toBe(total);
    });

    it('adds nothing when a later batch fails', async () => {
        const total = MEMBER_BATCH_LIMIT + 5;
        await seedCounterparties(total);
        await f.dataSource.query(
            `CREATE FUNCTION fill_fail() RETURNS trigger LANGUAGE plpgsql AS
             $$ BEGIN IF NEW."partnerId" = ${total} THEN RAISE EXCEPTION 'later batch'; END IF; RETURN NEW; END $$;
             CREATE TRIGGER fill_fail BEFORE INSERT ON partner_territory_member FOR EACH ROW EXECUTE FUNCTION fill_fail()`,
        );
        try {
            await expect(f.fill.confirm(f.ctx, b2bA, {}, total)).rejects.toThrow(/later batch/);
        } finally {
            await f.dataSource.query(
                'DROP TRIGGER fill_fail ON partner_territory_member; DROP FUNCTION fill_fail()',
            );
        }
        expect(await countIn(b2bA)).toBe(0);
    });

    it('refreshes the product slices of a large product fill as one range change', async () => {
        const product = await productTerritory('p');
        const total = MEMBER_BATCH_LIMIT + 3;
        await seedCounterparties(total);
        expect(await f.fill.confirm(f.ctx, product, {}, total, '2026-02-01')).toBe(total);
        const [{ slices }] = await f.dataSource.query(
            'SELECT count(*)::int AS slices FROM territory_counterparty_product',
        );
        expect(slices).toBe(total);
        expect(await f.dataSource.query('SELECT pairs FROM territory_range_change')).toEqual([
            { pairs: total },
        ]);
    });

    it('skips the customers whose products another territory holds and adds all the others', async () => {
        const holder = await productTerritory('p');
        const target = await productTerritory('q', 2);
        const total = MEMBER_BATCH_LIMIT + 3;
        await seedCounterparties(total);
        await f.members.add(f.ctx, holder, [1, total], '2026-01-01');

        const preview = await f.fill.preview(f.ctx, target, {}, { take: 50 }, '2026-02-01');
        expect(preview).toMatchObject({
            totalMatching: total,
            addableCount: total - 2,
            takenCount: 0,
            conflictCount: 2,
        });
        expect(preview.conflicts.map(c => c.id).sort()).toEqual(['1', String(total)].sort());
        expect(preview.conflicts[0]).toMatchObject({
            otherTerritoryName: 'p',
            otherTerritories: 1,
            products: 1,
        });
        expect(preview.items.find(i => i.id === '1')?.productConflict).toBe(true);
        const capped = await f.fill.preview(f.ctx, target, {}, { take: 1 }, '2026-02-01');
        expect([capped.conflicts.length, capped.conflictCount]).toEqual([1, 2]);

        expect(await f.fill.confirm(f.ctx, target, {}, total - 2, '2026-02-01')).toBe(total - 2);
        expect(await countIn(target)).toBe(total - 2);
        expect(await countIn(holder)).toBe(2);
        const after = await f.fill.preview(f.ctx, target, {}, {}, '2026-02-01');
        expect(after).toMatchObject({ addableCount: 0, takenCount: total - 2, conflictCount: 2 });
        await expect(f.fill.confirm(f.ctx, target, {}, 0)).rejects.toMatchObject({
            extensions: { code: 'TERRITORY_FILL_NOTHING' },
        });
    });

    it('does not skip a customer whose other range ends before the members would start', async () => {
        const holder = await productTerritory('p');
        const target = await productTerritory('q', 2);
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, holder, [cp], '2020-01-01');
        await f.dataSource.query(
            `UPDATE territory_counterparty_product SET "validTo" = '2026-02-01' WHERE "territoryId" = $1`,
            [holder],
        );
        const preview = await f.fill.preview(f.ctx, target, {}, {}, '2026-02-01');
        expect(preview).toMatchObject({ addableCount: 1, conflictCount: 0 });
    });

    it('never lets a skipped customer take a place in a portion', async () => {
        const holder = await productTerritory('p');
        const target = await productTerritory('q', 2);
        const total = FILL_CEILING + 4;
        await seedCounterparties(total);
        await f.members.add(f.ctx, holder, [1, 2], '2026-01-01');
        const start = '2099-01-01';
        expect(await f.fill.confirm(f.ctx, target, {}, total - 2, start)).toBe(FILL_CEILING);
        expect(await f.fill.confirm(f.ctx, target, {}, 2, start)).toBe(2);
        const after = await f.fill.preview(f.ctx, target, {}, { take: 0 }, start);
        expect(after).toMatchObject({ addableCount: 0, conflictCount: 2 });
    }, 300_000);

    it('keeps one holder when two product territories fill the same customer at once', async () => {
        const first = await productTerritory('p');
        const second = await productTerritory('q', 2);
        await f.counterparty(true);
        const results = await Promise.allSettled([
            f.fill.confirm(f.ctx, first, {}, 1, '2026-02-01'),
            f.fill.confirm(f.ctx, second, {}, 1, '2026-02-01'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await countIn(first)) + (await countIn(second))).toBe(1);
    });

    it('fills a set over the ceiling in repeated confirms, lowest ids first', async () => {
        const rest = 3;
        const total = FILL_CEILING + rest;
        await seedCounterparties(total);
        const start = '2099-01-01';
        const preview = (day?: string): ReturnType<typeof f.fill.preview> =>
            f.fill.preview(f.ctx, b2bA, {}, { take: 0 }, day);

        await expect(f.fill.confirm(f.ctx, b2bA, {}, FILL_CEILING, start)).rejects.toThrow(
            /preview again/,
        );
        expect(await countIn(b2bA)).toBe(0);

        expect(await f.fill.confirm(f.ctx, b2bA, {}, total, start)).toBe(FILL_CEILING);
        const [{ last }] = await f.dataSource.query(
            'SELECT max("partnerId")::int AS last FROM partner_territory_member',
        );
        expect(last).toBe(FILL_CEILING);
        // Members that start later are taken for the start day and for any earlier one.
        expect((await preview(start)).addableCount).toBe(rest);
        expect((await preview()).addableCount).toBe(rest);

        expect(await f.fill.confirm(f.ctx, b2bA, {}, rest, start)).toBe(rest);
        expect((await preview(start)).addableCount).toBe(0);
        expect(await countIn(b2bA)).toBe(total);
    }, 120_000);

    it('lets one of two concurrent fills win and the other fail', async () => {
        await f.counterparty(true);
        const results = await Promise.allSettled([
            f.fill.confirm(f.ctx, b2bA, {}, 1),
            f.fill.confirm(f.ctx, b2bB, {}, 1),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
        expect((await countIn(b2bA)) + (await countIn(b2bB))).toBe(1);
    });
});
