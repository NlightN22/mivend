import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerSite } from '../../entities/partner-site.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the derived union, its paging and count in SQL, and the direct-link refusals.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partner_sites_derived');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (counterpartyId: number, name: string): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(counterpartyId),
                name,
                responsibleAdministratorId: '1',
            })
        ).id,
    );
const rows = async (partnerId: number): Promise<Array<[number, string | null, boolean]>> =>
    (await f.siteRead.sitesOfPartner(f.ctx, partnerId, {})).items.map(i => [
        i.siteId,
        i.origin,
        i.directlyLinked,
    ]);
const DERIVED = { extensions: { code: 'PARTNER_SITE_DERIVED' } };

describe('derived partner sites', () => {
    it('shows the sites of the first counterparty right after createPartner, with the link day', async () => {
        const owner = await f.counterparty('Owner');
        const [s1, s2] = [await f.site(owner, { name: 'A' }), await f.site(owner, { name: 'B' })];
        const p = await partnerOf(owner, 'P');
        const list = await f.siteRead.sitesOfPartner(f.ctx, p, {});
        expect(list.totalItems).toBe(2);
        expect(list.items.map(i => [i.siteId, i.origin, i.directlyLinked])).toEqual([
            [Number(s1.id), 'counterparty', false],
            [Number(s2.id), 'counterparty', false],
        ]);
        expect(list.items[0].validFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(await f.dataSource.getRepository(PartnerSite).count()).toBe(0);
    });

    it('adds the sites of a counterparty linked later and a site created after the link', async () => {
        const [first, second] = [await f.counterparty('First'), await f.counterparty('Second')];
        const p = await partnerOf(first, 'P');
        const early = await f.site(second, { name: 'A early' });
        expect(await rows(p)).toEqual([]);
        await f.links.link(f.ctx, p, second);
        const late = await f.site(second, { name: 'B late' });
        expect(await rows(p)).toEqual([
            [Number(early.id), 'counterparty', false],
            [Number(late.id), 'counterparty', false],
        ]);
    });

    it('moves the sites with the counterparty to the other partner and drops them on unlink', async () => {
        const [a, b, c] = [
            await f.counterparty('A'),
            await f.counterparty('B'),
            await f.counterparty('C'),
        ];
        const site = await f.site(b);
        const [p, q] = [await partnerOf(a, 'P'), await partnerOf(c, 'Q')];
        await f.links.link(f.ctx, p, b);
        await f.structure.moveCounterparty(f.ctx, b, q, 'moved');
        expect(await rows(p)).toEqual([]);
        expect(await rows(q)).toEqual([[Number(site.id), 'counterparty', false]]);
        await f.links.unlink(f.ctx, q, b);
        expect(await rows(q)).toEqual([]);
    });

    it('unites derived and direct sites without a duplicate and marks a site that is both', async () => {
        const [own, other] = [await f.counterparty('Own'), await f.counterparty('Other')];
        const [extra, joined] = [await f.site(other, { name: 'A extra' }), await f.site(other)];
        const p = await partnerOf(own, 'P');
        const derived = await f.site(own, { name: 'B derived' });
        await f.siteLinks.link(f.ctx, p, Number(extra.id));
        expect(await rows(p)).toEqual([
            [Number(extra.id), 'direct', true],
            [Number(derived.id), 'counterparty', false],
        ]);
        await f.siteLinks.link(f.ctx, p, Number(joined.id));
        await f.links.link(f.ctx, p, other);
        const list = await f.siteRead.sitesOfPartner(f.ctx, p, {});
        expect(list.totalItems).toBe(3);
        expect(list.items.map(i => [i.siteId, i.origin, i.directlyLinked]).sort()).toEqual(
            [
                [Number(extra.id), 'counterparty', true],
                [Number(joined.id), 'counterparty', true],
                [Number(derived.id), 'counterparty', false],
            ].sort(),
        );
    });

    it('pages and counts the union in SQL, in one stable order', async () => {
        const [own, other] = [await f.counterparty('Own'), await f.counterparty('Other')];
        const p = await partnerOf(own, 'P');
        const expected: number[] = [];
        for (let i = 0; i < 7; i++) {
            const site = await f.site(i % 2 ? other : own, { name: `Site ${i}` });
            if (i % 2) await f.siteLinks.link(f.ctx, p, Number(site.id));
            expected.push(Number(site.id));
        }
        await f.site(other, { name: 'Site 9 unrelated' });
        const seen: number[] = [];
        for (const skip of [0, 3, 6]) {
            const page = await f.siteRead.sitesOfPartner(f.ctx, p, { take: 3, skip });
            expect(page.totalItems).toBe(7);
            seen.push(...page.items.map(i => i.siteId));
        }
        expect(seen).toEqual(expected);
        const none = await f.siteRead.sitesOfPartner(f.ctx, p, { take: 0 });
        expect([none.items.length, none.totalItems]).toEqual([0, 7]);
    });

    it('hides a derived site whose owner counterparty the caller cannot see', async () => {
        const [own, second] = [await f.counterparty('Own'), await f.counterparty('Second')];
        const p = await partnerOf(own, 'P');
        await f.links.link(f.ctx, p, second);
        const [visible] = [await f.site(own), await f.site(second)];
        f.state.hiddenCounterparties = [second];
        const list = await f.siteRead.sitesOfPartner(f.ctx, p, {});
        expect([list.totalItems, list.items.map(i => i.siteId)]).toEqual([1, [Number(visible.id)]]);
        f.state.hiddenCounterparties = [];
        f.state.scope = { kind: 'own', administratorId: 2 };
        expect((await f.siteRead.sitesOfPartner(f.ctx, p, {})).totalItems).toBe(0);
    });

    it('follows the counterparties into the survivor of a merge; the retired id reads the survivor', async () => {
        const [a, b] = [await f.counterparty('A'), await f.counterparty('B')];
        const site = await f.site(a);
        const [p, q] = [await partnerOf(a, 'P'), await partnerOf(b, 'Q')];
        await f.structure.mergePartners(f.ctx, p, q, 'merge');
        expect(await rows(q)).toEqual([[Number(site.id), 'counterparty', false]]);
        expect(await rows(p)).toEqual(await rows(q));
        await expect(f.siteLinks.unlink(f.ctx, p, Number(site.id))).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RETIRED' },
        });
    });
});

describe('direct links next to derived sites', () => {
    it('refuses a direct link for a derived site and writes no row', async () => {
        const own = await f.counterparty('Own');
        const [p, site] = [await partnerOf(own, 'P'), await f.site(own)];
        await expect(f.siteLinks.link(f.ctx, p, Number(site.id))).rejects.toMatchObject(DERIVED);
        expect(await f.dataSource.getRepository(PartnerSite).count()).toBe(0);
    });

    it('refuses to unlink a derived-only site and still answers not linked for a foreign one', async () => {
        const [own, other] = [await f.counterparty('Own'), await f.counterparty('Other')];
        const [p, mine, foreign] = [
            await partnerOf(own, 'P'),
            await f.site(own),
            await f.site(other),
        ];
        await expect(f.siteLinks.unlink(f.ctx, p, Number(mine.id))).rejects.toMatchObject(DERIVED);
        await expect(f.siteLinks.unlink(f.ctx, p, Number(foreign.id))).rejects.toMatchObject({
            extensions: { code: 'PARTNER_SITE_NOT_LINKED' },
        });
        expect((await rows(p)).map(r => r[0])).toEqual([Number(mine.id)]);
    });

    it('removes only the direct link of a site that is both; the site stays through the counterparty', async () => {
        const [own, other] = [await f.counterparty('Own'), await f.counterparty('Other')];
        const [p, site] = [await partnerOf(own, 'P'), await f.site(other)];
        await f.siteLinks.link(f.ctx, p, Number(site.id));
        await f.links.link(f.ctx, p, other);
        await f.siteLinks.unlink(f.ctx, p, Number(site.id));
        expect(await rows(p)).toEqual([[Number(site.id), 'counterparty', false]]);
        await expect(f.siteLinks.unlink(f.ctx, p, Number(site.id))).rejects.toMatchObject(DERIVED);
    });

    it('keeps one row for the site when a site link races the counterparty link', async () => {
        const [own, other] = [await f.counterparty('Own'), await f.counterparty('Other')];
        const [p, site] = [await partnerOf(own, 'P'), await f.site(other)];
        const [siteLink, counterpartyLink] = await Promise.allSettled([
            f.siteLinks.link(f.ctx, p, Number(site.id)),
            f.links.link(f.ctx, p, other),
        ]);
        expect(counterpartyLink.status).toBe('fulfilled');
        if (siteLink.status === 'rejected') expect(siteLink.reason).toMatchObject(DERIVED);
        expect(await rows(p)).toEqual([
            [Number(site.id), 'counterparty', siteLink.status === 'fulfilled'],
        ]);
    });
});

describe('site search for the link picker', () => {
    it('leaves out the sites the partner already shows, derived or direct', async () => {
        const [own, other] = [await f.counterparty('Own'), await f.counterparty('Other')];
        const p = await partnerOf(own, 'P');
        await f.site(own, { name: 'Depot derived' });
        const [direct, free] = [
            await f.site(other, { name: 'Depot direct' }),
            await f.site(other, { name: 'Depot free' }),
        ];
        await f.siteLinks.link(f.ctx, p, Number(direct.id));
        expect(await f.siteRead.search(f.ctx, 'depot')).toHaveLength(3);
        const found = await f.siteRead.search(f.ctx, 'depot', p);
        expect(found.map(s => [s.siteId, s.origin, s.directlyLinked])).toEqual([
            [Number(free.id), null, false],
        ]);
    });

    it('ignores the exclusion for a partner the caller cannot see', async () => {
        const own = await f.counterparty('Own');
        const p = await partnerOf(own, 'P');
        await f.site(own, { name: 'Depot' });
        f.state.scope = { kind: 'own', administratorId: 2 };
        expect(await f.siteRead.search(f.ctx, 'depot', p)).toHaveLength(1);
    });
});
