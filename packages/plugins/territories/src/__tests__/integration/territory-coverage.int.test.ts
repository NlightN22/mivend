import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the partner counts, the days without a territory and the owner team scope are decided in SQL.
let f: Fixture;
let b2b: number;
let b2c: number;
let territory: number;

const partnerWith = async (
    counterparties: number[],
    owner: string | null = null,
): Promise<number> => {
    const p = Number((await f.partners.partner(`P${counterparties.join('-')}`, owner)).id);
    for (const c of counterparties) await f.partners.link(p, c);
    return p;
};
const cp = async (active = true, group = 'grp-1'): Promise<number> =>
    Number((await f.counterparty(active, 'dept-1', group)).id);
const cover = (partnerId: number, channelId = b2b): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO "partner_territory_member" ("uuid","territoryId","partnerId","channelId",kind,"validFrom")
         VALUES (gen_random_uuid(), $1, $2, $3, 'primary', '2026-01-01')`,
        [territory, partnerId, channelId],
    );

beforeAll(async () => {
    f = await createFixture('territories_coverage');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'North')`,
    );
    territory = Number((await f.territory('a', 'dept-1', 'b2b')).id);
    b2b = Number((await f.channel('b2b')).id);
    b2c = Number((await f.channel('b2c')).id);
    await f.watch('grp-1', 'b2b');
    await f.watch('grp-1', 'b2c');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const cardOf = async (
    groupErpId: string,
    channel: number,
): Promise<{ total: number; withTerritory: number; withoutTerritory: number } | undefined> =>
    (await f.coverage.cards(f.ctx)).find(
        c => c.groupErpId === groupErpId && c.channelId === String(channel),
    );

describe('territory coverage by partner', () => {
    it('shows nothing while no group is watched, and nothing of a group that is not', async () => {
        await f.dataSource.query('TRUNCATE "territory_control" RESTART IDENTITY');
        await partnerWith([await cp()]);
        expect(await f.coverage.cards(f.ctx)).toEqual([]);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
        await f.watch('grp-2', 'b2b');
        await partnerWith([await cp(true, 'grp-2')]);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(1);
        expect((await f.coverage.withoutTerritory(f.ctx, b2c, {})).totalItems).toBe(0);
    });

    it('shows a watched group with no partners as an empty card', async () => {
        await f.watch('grp-empty', 'b2b');
        expect(await cardOf('grp-empty', b2b)).toMatchObject({ total: 0, withTerritory: 0 });
    });

    it('counts a partner once however many counterparties it has, and skips a partner with no active counterparty', async () => {
        const two = await partnerWith([await cp(), await cp()]);
        await partnerWith([await cp(false)]);
        await partnerWith([]);
        const ended = await partnerWith([await cp()]);
        await f.dataSource.query(
            `UPDATE "partner_counterparty" SET "validTo" = '2026-01-02' WHERE "partnerId" = $1`,
            [ended],
        );
        await cover(two);
        expect(await cardOf('grp-1', b2b)).toMatchObject({
            total: 1,
            withTerritory: 1,
            withoutTerritory: 0,
        });
        expect(await cardOf('grp-1', b2c)).toMatchObject({ total: 1, withTerritory: 0 });
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
        expect((await f.coverage.withoutTerritory(f.ctx, b2c, {})).items).toMatchObject([
            { id: String(two), counterpartiesCount: 2 },
        ]);
    });

    it('does not count a retired or inactive partner', async () => {
        const c = await cp();
        const retired = await partnerWith([c]);
        await f.dataSource.query(
            `UPDATE "partner" SET "retiredIntoPartnerId" = 999 WHERE id = $1`,
            [retired],
        );
        const inactive = await partnerWith([await cp()]);
        await f.dataSource.query(`UPDATE "partner" SET "status" = 'inactive' WHERE id = $1`, [
            inactive,
        ]);
        expect((await cardOf('grp-1', b2b))?.total).toBe(0);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
    });

    it('a watched parent covers its subgroups at any depth, counting each partner once', async () => {
        const groups = f.dataSource.getRepository(CounterpartyGroupErp);
        const make = (erpId: string, parentId: string | null): Promise<unknown> =>
            groups.save(
                Object.assign(new CounterpartyGroupErp(), { erpId, name: erpId, parentId }),
            );
        await make('top', null);
        await make('mid', 'top');
        await make('leaf', 'mid');
        await partnerWith([await cp(true, 'top'), await cp(true, 'leaf')]);
        await partnerWith([await cp(true, 'mid')]);
        await partnerWith([await cp(true, 'elsewhere')]);
        await f.watch('top', 'b2b');
        await f.watch('mid', 'b2b');
        await f.watch('leaf', 'b2b');
        expect(await cardOf('top', b2b)).toMatchObject({ total: 2 });
        expect(await cardOf('mid', b2b)).toMatchObject({ total: 2 });
        expect(await cardOf('leaf', b2b)).toMatchObject({ total: 1 });
        const all = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(all.items.find(i => i.counterpartiesCount === 2)).toBeDefined();
    });

    it('a partner with a territory in the channel is not listed; a closed record returns it with the days since the end', async () => {
        const p = await partnerWith([await cp()]);
        await f.dataSource.query(`UPDATE "partner" SET "createdAt" = '2025-01-01'`);
        await cover(p);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
        await f.dataSource.query(`UPDATE "partner_territory_member" SET "validTo" = '2026-02-01'`);
        const list = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(list.items).toMatchObject([
            { id: String(p), name: `P${list.items[0].name.slice(1)}`, channelName: 'b2b' },
        ]);
        expect(list.items[0].number).toMatch(/^9/);
        expect(list.items[0].daysWithout).toBeGreaterThan(30);
    });

    it('filters, searches and sorts by the days, the counterparties count, the name and the number', async () => {
        const fresh = await partnerWith([await cp()]);
        const old = await partnerWith([await cp(), await cp()]);
        await f.dataSource.query(
            `UPDATE "partner" SET "createdAt" = now() - interval '40 days' WHERE id = ${old}`,
        );
        const idsOf = async (options: object): Promise<string[]> =>
            (await f.coverage.withoutTerritory(f.ctx, b2b, options)).items.map(i => i.id);
        expect(await idsOf({ filter: { daysWithout: { gte: 30 } } })).toEqual([String(old)]);
        expect(await idsOf({})).toEqual([String(old), String(fresh)]);
        expect(await idsOf({ sort: { counterpartiesCount: 'ASC' } })).toEqual([
            String(fresh),
            String(old),
        ]);
        expect(await idsOf({ filter: { counterpartiesCount: { eq: 2 } } })).toEqual([String(old)]);
        const number = (
            await f.dataSource.query('SELECT "number" FROM partner WHERE id = $1', [fresh])
        )[0].number;
        expect(await idsOf({ search: number })).toEqual([String(fresh)]);
    });

    it('limits a head to the partners whose owner is in the own team, and gives a manager nothing', async () => {
        const mine = await partnerWith([await cp()], '7');
        await partnerWith([await cp()], '9');
        await partnerWith([await cp()], null);
        f.state.teams.set('2', ['2', '7']);
        f.state.scope = { kind: 'department', administratorId: '2' };
        expect(await cardOf('grp-1', b2b)).toMatchObject({ total: 1 });
        const list = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(list.items.map(i => i.id)).toEqual([String(mine)]);
        f.state.teams.set('2', ['2']);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
        f.state.scope = { kind: 'own', administratorId: '2' };
        expect(await f.coverage.cards(f.ctx)).toEqual([]);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
    });

    it('takes the owner of a partner from its territory when it has no owner assignment', async () => {
        const p = await partnerWith([await cp()]);
        await cover(p, b2c);
        await f.dataSource.query(`UPDATE "territory" SET "headAdministratorId" = '7'`);
        f.state.teams.set('2', ['2', '7']);
        f.state.scope = { kind: 'department', administratorId: '2' };
        expect((await cardOf('grp-1', b2b))?.total).toBe(1);
        f.state.teams.set('2', ['2']);
        expect((await cardOf('grp-1', b2b))?.total).toBe(0);
    });
});
