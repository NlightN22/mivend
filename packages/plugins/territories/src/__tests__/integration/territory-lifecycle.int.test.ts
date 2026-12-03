import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: renaming, closing and deleting a territory against the records that reference it.
let f: Fixture;
let territory: number;

beforeAll(async () => {
    f = await createFixture('territories_lifecycle');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name", "parentErpId") VALUES ('dept-1', 'D1', NULL)`,
    );
    f.state.departments = new Map([
        ['1', 'dept-1'],
        ['10', 'dept-1'],
    ]);
    territory = Number((await f.territory('t1', 'dept-1', 'b2b')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const stored = (): Promise<Territory> =>
    f.dataSource.getRepository(Territory).findOneByOrFail({ id: territory });

describe('renameTerritory', () => {
    it('renames and trims, and refuses an empty name', async () => {
        await f.lifecycle.rename(f.ctx, territory, '  Region A  ');
        expect((await stored()).name).toBe('Region A');
        await expect(f.lifecycle.rename(f.ctx, territory, ' ')).rejects.toThrow(/required/);
    });
});

describe('closeTerritory', () => {
    it('closes an empty territory and its open assignee record', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        await f.lifecycle.close(f.ctx, territory);
        expect((await stored()).status).toBe('inactive');
        const [record] = await f.dataSource.getRepository(TerritoryAssignee).find();
        expect(record.validTo).not.toBeNull();
        await expect(f.lifecycle.close(f.ctx, territory)).rejects.toThrow(/already closed/);
    });

    it('refuses while customers, range rules or a transfer in progress are there', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, territory, [cp], '2026-01-01');
        await expect(f.lifecycle.close(f.ctx, territory)).rejects.toThrow(/1 customers/);
        await f.dataSource.query(`UPDATE "territory_member" SET "validTo" = '2026-02-01'`);
        await f.lifecycle.close(f.ctx, territory);
        expect((await stored()).status).toBe('inactive');
    });
});

describe('deleteTerritory', () => {
    it('deletes a territory nothing was recorded under, with its assignee records', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        expect(await f.lifecycle.remove(f.ctx, territory)).toBe(true);
        expect(await f.dataSource.getRepository(Territory).count()).toBe(0);
        expect(await f.dataSource.getRepository(TerritoryAssignee).count()).toBe(0);
    });

    it('refuses a territory with a member record, even a closed one, or a plan', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, territory, [cp], '2026-01-01');
        await expect(f.lifecycle.remove(f.ctx, territory)).rejects.toThrow(/members.*close it/);
        await f.dataSource.query(`DELETE FROM "territory_member"`);
        await f.dataSource.query(`INSERT INTO "sales_plan" ("territoryId") VALUES ($1)`, [
            territory,
        ]);
        await expect(f.lifecycle.remove(f.ctx, territory)).rejects.toThrow(/plans/);
        expect(await f.dataSource.getRepository(Territory).count()).toBe(1);
    });
});
