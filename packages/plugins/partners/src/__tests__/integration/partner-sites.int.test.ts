import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntityNotFoundError, ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PartnerSite } from '../../entities/partner-site.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: identity assignment, the open-link index, the aggregate lock and the bounded defect query.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partner_sites');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partner = async (name: string): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(await f.counterparty(`${name} own`)),
                name,
                responsibleAdministratorId: '1',
            })
        ).id,
    );
const openRows = (partnerId: number, siteId: number): Promise<PartnerSite[]> =>
    f.dataSource.getRepository(PartnerSite).find({ where: { partnerId, siteId } });

describe('site identity', () => {
    it('gives every site a uuid, a distinct numeric number and the default address facts', async () => {
        const owner = await f.counterparty('Owner');
        const a = await f.site(owner);
        const b = await f.site(owner);
        expect(a.uuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(a.number).toMatch(/^\d{7}$/);
        expect(a.number).not.toBe(b.number);
        expect([a.addressSource, a.locationConfirmed, a.lastCheckedAt]).toEqual([
            'erp',
            false,
            null,
        ]);
    });

    it('keeps the uuid and the number across an update', async () => {
        const site = await f.site(await f.counterparty('Owner'));
        const repo = f.dataSource.getRepository(site.constructor as never) as never as {
            save: (row: unknown) => Promise<{ uuid: string; number: string }>;
        };
        const saved = await repo.save(Object.assign(site, { name: 'Renamed' }));
        expect([saved.uuid, saved.number]).toEqual([site.uuid, site.number]);
    });

    it('refuses an address source outside the managed set', async () => {
        await expect(
            f.site(await f.counterparty('Owner'), { addressSource: 'guess' }),
        ).rejects.toThrow(/CHK_trading_point_address_source/);
    });

    it('allows a site served by no partner and no extra counterparty', async () => {
        const site = await f.site(await f.counterparty('Owner'));
        const p = await partner('P');
        expect((await f.siteRead.sitesOfPartner(f.ctx, p, {})).items).toEqual([]);
        expect(site.id).toBeDefined();
    });
});

describe('partner site link', () => {
    it('links a site, lists it with address facts, and refuses a duplicate open link', async () => {
        const [p, site] = [await partner('P'), await f.site(await f.counterparty('Owner'))];
        await f.siteLinks.link(f.ctx, p, Number(site.id));
        await expect(f.siteLinks.link(f.ctx, p, Number(site.id))).rejects.toMatchObject({
            extensions: { code: 'PARTNER_SITE_ALREADY_LINKED' },
        });
        const list = await f.siteRead.sitesOfPartner(f.ctx, p, {});
        expect(list.totalItems).toBe(1);
        expect(list.items[0]).toMatchObject({
            siteId: Number(site.id),
            number: site.number,
            counterpartyName: 'Owner',
            address: 'Main street 1',
            latitude: 10,
            addressSource: 'erp',
            locationConfirmed: false,
            defects: [],
        });
    });

    it('lets one site serve many partners and one partner own many sites', async () => {
        const owner = await f.counterparty('Owner');
        const [p, q] = [await partner('P'), await partner('Q')];
        const [s1, s2] = [await f.site(owner), await f.site(owner)];
        for (const [partnerId, site] of [
            [p, s1],
            [p, s2],
            [q, s1],
        ] as const) {
            await f.siteLinks.link(f.ctx, partnerId, Number(site.id));
        }
        expect((await f.siteRead.sitesOfPartner(f.ctx, p, {})).totalItems).toBe(2);
        expect((await f.siteRead.sitesOfPartner(f.ctx, q, {})).totalItems).toBe(1);
    });

    it('closes the link on unlink, keeps the history and allows a re-link', async () => {
        const [p, site] = [await partner('P'), await f.site(await f.counterparty('Owner'))];
        const id = Number(site.id);
        await f.dataSource
            .getRepository(PartnerSite)
            .save({ partnerId: p, siteId: id, validFrom: '2020-01-01', validTo: null });
        await f.siteLinks.unlink(f.ctx, p, id);
        expect((await openRows(p, id))[0].validTo).not.toBeNull();
        await expect(f.siteLinks.unlink(f.ctx, p, id)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_SITE_NOT_LINKED' },
        });
        await f.siteLinks.link(f.ctx, p, id);
        expect(await openRows(p, id)).toHaveLength(2);
    });

    it('creates exactly one open link when the same pair is linked concurrently', async () => {
        const [p, site] = [await partner('P'), await f.site(await f.counterparty('Owner'))];
        const results = await Promise.allSettled(
            Array.from({ length: 5 }, () => f.siteLinks.link(f.ctx, p, Number(site.id))),
        );
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results.filter(x => x.status === 'rejected')) {
            expect((r as PromiseRejectedResult).reason).toMatchObject({
                extensions: { code: 'PARTNER_SITE_ALREADY_LINKED' },
            });
        }
        expect(await openRows(p, Number(site.id))).toHaveLength(1);
    });

    it('treats a site of an invisible counterparty as missing and refuses a foreign partner', async () => {
        const owner = await f.counterparty('Owner');
        const [p, site] = [await partner('P'), await f.site(owner)];
        f.state.hiddenCounterparties = [owner];
        await expect(f.siteLinks.link(f.ctx, p, Number(site.id))).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
        f.state.hiddenCounterparties = [];
        f.state.unwritableCounterparties = [owner];
        await expect(f.siteLinks.link(f.ctx, p, Number(site.id))).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        f.state.unwritableCounterparties = [];
        f.state.scope = { kind: 'own', administratorId: 2 };
        await expect(f.siteLinks.link(f.ctx, p, Number(site.id))).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });

    it('hides the sites of a partner the caller cannot see and the sites of hidden counterparties', async () => {
        const owner = await f.counterparty('Owner');
        const [p, site] = [await partner('P'), await f.site(owner)];
        await f.siteLinks.link(f.ctx, p, Number(site.id));
        f.state.hiddenCounterparties = [owner];
        expect((await f.siteRead.sitesOfPartner(f.ctx, p, {})).items).toEqual([]);
        f.state.hiddenCounterparties = [];
        f.state.scope = { kind: 'own', administratorId: 2 };
        expect((await f.siteRead.sitesOfPartner(f.ctx, p, {})).items).toEqual([]);
    });
});

describe('site defects', () => {
    it('lists sites without an address or usable coordinates, bounded and paged', async () => {
        const owner = await f.counterparty('Owner');
        await f.site(owner);
        await f.site(owner, { address: '   ' });
        await f.site(owner, { latitude: null, longitude: null });
        await f.site(owner, { latitude: 0, longitude: 0 });
        await f.site(owner, { latitude: 95, longitude: 20 });
        const all = await f.siteRead.defects(f.ctx, {});
        expect(all.totalItems).toBe(4);
        expect(all.items.every(i => i.defects.length > 0)).toBe(true);
        const page = await f.siteRead.defects(f.ctx, { take: 2, skip: 3 });
        expect([page.items.length, page.totalItems]).toEqual([1, 4]);
        expect((await f.siteRead.defects(f.ctx, { take: 100000 })).items.length).toBe(4);
    });

    it('lists and counts active sites only, inactive ones when the defect filter asks', async () => {
        const owner = await f.counterparty('Owner');
        const active = await f.site(owner, { address: '' });
        const inactive = await f.site(owner, { address: '', isActive: false });
        const ids = async (filter?: object): Promise<number[]> =>
            (await f.siteRead.defects(f.ctx, { filter } as never)).items.map(i => i.siteId);
        expect(await ids()).toEqual([Number(active.id)]);
        expect((await f.siteRead.defects(f.ctx, { take: 0 })).totalItems).toBe(1);
        expect(await ids({ defects: { in: ['INACTIVE'] } })).toEqual([Number(inactive.id)]);
        expect(await ids({ defects: { notIn: ['INACTIVE'] } })).toEqual([Number(active.id)]);
    });

    it('stays inside the counterparty scope', async () => {
        const owner = await f.counterparty('Owner');
        await f.site(owner, { address: '' });
        f.state.hiddenCounterparties = [owner];
        expect((await f.siteRead.defects(f.ctx, {})).totalItems).toBe(0);
    });
});

describe('site search', () => {
    it('finds by address or name, treats wildcards literally and is bounded to 20', async () => {
        const owner = await f.counterparty('Owner');
        await f.site(owner, { name: 'Depot', address: 'Harbour road 5' });
        await f.site(owner, { name: 'Shop 100%', address: 'Elm street 2' });
        expect((await f.siteRead.search(f.ctx, 'harbour')).map(s => s.name)).toEqual(['Depot']);
        expect((await f.siteRead.search(f.ctx, 'shop')).map(s => s.address)).toEqual([
            'Elm street 2',
        ]);
        expect(await f.siteRead.search(f.ctx, '100%')).toHaveLength(1);
        expect(await f.siteRead.search(f.ctx, '%')).toHaveLength(1);
        expect(await f.siteRead.search(f.ctx, '  ')).toEqual([]);
        for (let i = 0; i < 25; i++) await f.site(owner, { name: `Bulk ${i}` });
        expect(await f.siteRead.search(f.ctx, 'bulk')).toHaveLength(20);
    });

    it('stays inside the counterparty scope', async () => {
        const owner = await f.counterparty('Owner');
        await f.site(owner, { name: 'Depot' });
        f.state.hiddenCounterparties = [owner];
        expect(await f.siteRead.search(f.ctx, 'depot')).toEqual([]);
    });
});

describe('merge and sites', () => {
    const logRows = (): Promise<Array<{ reason: string }>> =>
        f.dataSource.query(
            `SELECT "reason" FROM "partner_structure_log" WHERE "operation" = 'merge'`,
        );

    it('keeps the source sites visible on the survivor without a duplicate open link', async () => {
        const owner = await f.counterparty('Owner');
        const [a, b] = [await partner('A'), await partner('B')];
        const [s1, s2, s3] = [await f.site(owner), await f.site(owner), await f.site(owner)];
        for (const [p, s] of [
            [a, s1],
            [a, s2],
            [b, s2],
            [b, s3],
        ] as const) {
            await f.siteLinks.link(f.ctx, p, Number(s.id));
        }
        await f.structure.mergePartners(f.ctx, a, b, 'merge test');
        const ids = (await f.siteRead.sitesOfPartner(f.ctx, a, {})).items.map(i => i.siteId);
        expect(ids.sort()).toEqual([s1, s2, s3].map(s => Number(s.id)).sort());
        expect(await openRows(a, Number(s1.id))).toHaveLength(0);
        const open = await f.dataSource
            .getRepository(PartnerSite)
            .find({ where: { partnerId: b, siteId: Number(s2.id) } });
        expect(open.filter(r => r.validTo === null)).toHaveLength(1);
        expect((await logRows())[0].reason).toContain('sites moved');
    });

    it('refuses unlink and link on a retired partner', async () => {
        const owner = await f.counterparty('Owner');
        const [a, b, site] = [await partner('A'), await partner('B'), await f.site(owner)];
        await f.structure.mergePartners(f.ctx, a, b, 'merge test');
        for (const op of [
            f.siteLinks.unlink(f.ctx, a, Number(site.id)),
            f.siteLinks.link(f.ctx, a, Number(site.id)),
        ]) {
            await expect(op).rejects.toMatchObject({ extensions: { code: 'PARTNER_RETIRED' } });
        }
    });

    it('never loses or duplicates a site when a link races a merge', async () => {
        const owner = await f.counterparty('Owner');
        const [a, b, site] = [await partner('A'), await partner('B'), await f.site(owner)];
        const results = await Promise.allSettled([
            f.siteLinks.link(f.ctx, a, Number(site.id)),
            f.structure.mergePartners(f.ctx, a, b, 'race'),
        ]);
        expect(results[1].status).toBe('fulfilled');
        const rows = await f.dataSource
            .getRepository(PartnerSite)
            .find({ where: { siteId: Number(site.id) } });
        const open = rows.filter(r => r.validTo === null);
        expect(open.length).toBeLessThanOrEqual(1);
        if (results[0].status === 'fulfilled') expect(open.map(r => r.partnerId)).toEqual([b]);
        else expect(open).toHaveLength(0);
    });
});

describe('counterparty sites bound', () => {
    const bulkSites = async (counterpartyId: number, count: number): Promise<void> => {
        const template = await f.site(counterpartyId);
        const columns = (
            await f.dataSource.query(
                `SELECT column_name AS name FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'trading_point'
                   AND column_name NOT IN ('id', 'erpId', 'uuid', 'number')`,
            )
        ).map((c: { name: string }) => `"${c.name}"`);
        const list = columns.join(', ');
        await f.dataSource.query(
            `INSERT INTO trading_point ("erpId", "uuid", ${list})
             SELECT 'bulk-' || g, gen_random_uuid(), ${list}
             FROM trading_point, generate_series(1, $1) g WHERE id = $2`,
            [count - 1, template.id],
        );
    };

    it('returns 200 sites of one counterparty', async () => {
        const owner = await f.counterparty('Bound own');
        await bulkSites(owner, 200);
        expect(await f.siteRead.ofCounterparty(f.ctx, owner)).toHaveLength(200);
    });

    it('fails closed with QUERY_TOO_LARGE at 201 sites instead of truncating', async () => {
        const owner = await f.counterparty('Bound own');
        await bulkSites(owner, 201);
        await expect(f.siteRead.ofCounterparty(f.ctx, owner)).rejects.toMatchObject({
            extensions: { code: 'QUERY_TOO_LARGE' },
        });
    });
});
