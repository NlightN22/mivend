import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the coverage counts, the days without a territory and the department scope are decided in SQL.
let f: Fixture;
let b2b: number;
let b2c: number;
let territory: number;

beforeAll(async () => {
    f = await createFixture('territories_coverage');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'North'), ('dept-2', 'South')`,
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

describe('territory coverage', () => {
    it('shows nothing while no group is watched, and nothing of a group that is not', async () => {
        await f.dataSource.query('TRUNCATE "territory_control" RESTART IDENTITY');
        await f.counterparty(true, 'dept-1');
        expect(await f.coverage.cards(f.ctx)).toEqual([]);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
        await f.watch('grp-2', 'b2b');
        await f.counterparty(true, 'dept-1', 'grp-2');
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(1);
        expect((await f.coverage.withoutTerritory(f.ctx, b2c, {})).totalItems).toBe(0);
    });

    it('shows a watched group with no active counterparties as an empty card', async () => {
        await f.watch('grp-empty', 'b2b');
        const card = (await f.coverage.cards(f.ctx)).find(c => c.groupErpId === 'grp-empty');
        expect(card).toMatchObject({ total: 0, withTerritory: 0, withoutTerritory: 0 });
    });

    it('a watched parent covers its subgroups at any depth, counting each counterparty once', async () => {
        const groups = f.dataSource.getRepository(CounterpartyGroupErp);
        const make = (erpId: string, parentId: string | null): Promise<unknown> =>
            groups.save(
                Object.assign(new CounterpartyGroupErp(), { erpId, name: erpId, parentId }),
            );
        await make('top', null);
        await make('mid', 'top');
        await make('leaf', 'mid');
        await f.counterparty(true, 'dept-1', 'top');
        await f.counterparty(true, 'dept-1', 'mid');
        await f.counterparty(true, 'dept-1', 'leaf');
        await f.counterparty(true, 'dept-1', 'elsewhere');
        await f.watch('top', 'b2b');
        await f.watch('mid', 'b2b');
        const cards = await f.coverage.cards(f.ctx);
        const card = (id: string): (typeof cards)[number] | undefined =>
            cards.find(c => c.groupErpId === id && c.channelId === String(b2b));
        expect(card('top')).toMatchObject({ total: 3 });
        expect(card('mid')).toMatchObject({ total: 2 });
        const all = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(all.items.filter(i => i.groupErpId === 'leaf')).toHaveLength(1);
    });

    it('counts active counterparties of a watched group per channel with and without a territory', async () => {
        const covered = Number((await f.counterparty(true, 'dept-1')).id);
        await f.counterparty(true, 'dept-1');
        await f.counterparty(true, 'dept-2');
        await f.counterparty(false, 'dept-1');
        await f.members.add(f.ctx, territory, [covered], '2026-01-01');
        const cards = await f.coverage.cards(f.ctx);
        const card = (channel: number): (typeof cards)[number] | undefined =>
            cards.find(c => c.groupErpId === 'grp-1' && c.channelId === String(channel));
        expect(card(b2b)).toMatchObject({ total: 3, withTerritory: 1, withoutTerritory: 2 });
        expect(card(b2c)).toMatchObject({ total: 3, withTerritory: 0, withoutTerritory: 3 });
        expect(cards).toHaveLength(2);
    });

    it('counts a counterparty once when it has a closed and a future-ending record', async () => {
        const cp = Number((await f.counterparty(true, 'dept-1')).id);
        await f.members.add(f.ctx, territory, [cp], '2020-01-01');
        await f.dataSource.query(`UPDATE "partner_territory_member" SET "validTo" = '2999-01-01'`);
        await f.dataSource.query(
            `INSERT INTO "partner_territory_member" ("uuid","territoryId","partnerId","channelId",kind,"validFrom","validTo")
             SELECT gen_random_uuid(), "territoryId", "partnerId", "channelId", kind, '2010-01-01', '2011-01-01' FROM "partner_territory_member"`,
        );
        const cards = await f.coverage.cards(f.ctx);
        const card = cards.find(c => c.groupErpId === 'grp-1' && c.channelId === String(b2b));
        expect(card).toMatchObject({ total: 1, withTerritory: 1, withoutTerritory: 0 });
    });

    it('lists the counterparties without a territory with the days since the last record ended', async () => {
        const cp = Number((await f.counterparty(true, 'dept-1')).id);
        await f.counterparty(false, 'dept-1');
        await f.members.add(f.ctx, territory, [cp], '2026-01-01');
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = false');
        await f.members.close(f.ctx, territory, [cp], '2026-02-01');
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = true');
        await f.dataSource.query(
            `UPDATE "counterparty" SET "createdAt" = '2025-01-01' WHERE id = ${cp}`,
        );
        const list = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(list.items.map(i => i.id)).toEqual([String(cp), expect.any(String)]);
        expect(list.items[0].daysWithout).toBeGreaterThan(30);
        expect(list.items[0].groupName).toBe('Group grp-1');
    });

    it('filters and sorts by the days without a territory', async () => {
        await f.counterparty(true, 'dept-1');
        const old = Number((await f.counterparty(true, 'dept-1')).id);
        await f.dataSource.query(
            `UPDATE "counterparty" SET "createdAt" = now() - interval '40 days' WHERE id = ${old}`,
        );
        const filtered = await f.coverage.withoutTerritory(f.ctx, b2b, {
            filter: { daysWithout: { gte: 30 } },
        });
        expect(filtered.items.map(i => i.id)).toEqual([String(old)]);
        const sorted = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(sorted.items[0].id).toBe(String(old));
    });

    it('sorts by the counterparty group name', async () => {
        await f.counterparty(true, 'dept-1', 'grp-2');
        await f.counterparty(true, 'dept-1', 'grp-1');
        await f.watch('grp-2', 'b2b');
        const list = await f.coverage.withoutTerritory(f.ctx, b2b, { sort: { groupName: 'ASC' } });
        expect(list.items.map(i => i.groupErpId)).toEqual(['grp-1', 'grp-2']);
    });

    it('limits a head to the counterparties whose ERP manager is in the own team, a manager without an administrator included, and gives a manager nothing', async () => {
        await f.counterparty(true, 'dept-1', 'grp-1', '7');
        await f.counterparty(true, 'dept-2', 'grp-1', '8');
        await f.counterparty(true, 'dept-2', 'grp-1', 'unlinked');
        f.state.teams.set('2', ['2', '8']);
        f.state.teamErpIds.set('2', ['erp-2', 'erp-8', 'erp-unlinked']);
        f.state.scope = { kind: 'department', administratorId: '2' };
        const list = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(list.items).toHaveLength(2);
        expect((await f.coverage.cards(f.ctx)).every(c => c.total === 2)).toBe(true);
        f.state.scope = { kind: 'own', administratorId: '2' };
        expect(await f.coverage.cards(f.ctx)).toEqual([]);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
    });
});
