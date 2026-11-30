import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory coverage', () => {
    it('returns no card while the directory has no active channel and no territory', async () => {
        await f.reset();
        await f.counterparty(true, 'dept-1');
        expect(await f.coverage.cards(f.ctx)).toEqual([]);
    });

    it('counts active counterparties per department and channel with and without a territory', async () => {
        const covered = Number((await f.counterparty(true, 'dept-1')).id);
        await f.counterparty(true, 'dept-1');
        await f.counterparty(true, 'dept-2');
        await f.counterparty(false, 'dept-1');
        await f.members.add(f.ctx, territory, [covered], '2026-01-01');
        const cards = await f.coverage.cards(f.ctx);
        const card = (dept: string, channel: number): (typeof cards)[number] | undefined =>
            cards.find(c => c.departmentErpId === dept && c.channelId === String(channel));
        expect(card('dept-1', b2b)).toMatchObject({
            total: 2,
            withTerritory: 1,
            withoutTerritory: 1,
        });
        expect(card('dept-1', b2c)).toMatchObject({
            total: 2,
            withTerritory: 0,
            withoutTerritory: 2,
        });
        expect(card('dept-2', b2b)).toMatchObject({ total: 1, withoutTerritory: 1 });
    });

    it('counts a counterparty once when it has a closed and a future-ending record', async () => {
        const cp = Number((await f.counterparty(true, 'dept-1')).id);
        await f.members.add(f.ctx, territory, [cp], '2020-01-01');
        await f.dataSource.query(`UPDATE "territory_member" SET "validTo" = '2999-01-01'`);
        await f.dataSource.query(
            `INSERT INTO "territory_member" ("uuid","territoryId","counterpartyId","channelId","validFrom","validTo")
             SELECT gen_random_uuid(), "territoryId", "counterpartyId", "channelId", '2010-01-01', '2011-01-01' FROM "territory_member"`,
        );
        const cards = await f.coverage.cards(f.ctx);
        const card = cards.find(c => c.departmentErpId === 'dept-1' && c.channelId === String(b2b));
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
        expect(list.items[0].departmentName).toBe('North');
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

    it('limits a head to the own department subtree and gives a manager nothing', async () => {
        await f.counterparty(true, 'dept-1');
        await f.counterparty(true, 'dept-2');
        f.state.scope = { kind: 'department', administratorId: '2', departmentId: 'dept-2' };
        const list = await f.coverage.withoutTerritory(f.ctx, b2b, {});
        expect(list.items.map(i => i.departmentErpId)).toEqual(['dept-2']);
        expect((await f.coverage.cards(f.ctx)).every(c => c.departmentErpId === 'dept-2')).toBe(
            true,
        );
        f.state.scope = { kind: 'own', administratorId: '2' };
        expect(await f.coverage.cards(f.ctx)).toEqual([]);
        expect((await f.coverage.withoutTerritory(f.ctx, b2b, {})).totalItems).toBe(0);
    });
});
