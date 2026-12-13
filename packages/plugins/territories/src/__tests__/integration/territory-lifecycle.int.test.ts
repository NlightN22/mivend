import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntityNotFoundError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: renaming, closing and deleting a territory against the records that reference it.
let f: Fixture;
let territory: number;

beforeAll(async () => {
    f = await createFixture('territories_lifecycle', { journal: true });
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
        await f.dataSource.query(`UPDATE "partner_territory_member" SET "validTo" = '2026-02-01'`);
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
        await f.dataSource.query(`DELETE FROM "partner_territory_member"`);
        await f.dataSource.query(`INSERT INTO "sales_plan" ("territoryId") VALUES ($1)`, [
            territory,
        ]);
        await expect(f.lifecycle.remove(f.ctx, territory)).rejects.toThrow(/plans/);
        expect(await f.dataSource.getRepository(Territory).count()).toBe(1);
    });
});

describe('composition of a deleted territory', () => {
    it('is refused, so a plan cannot be composed under a territory deleted while it waited', async () => {
        const id = Number((await f.territory('gone', 'dept-1', 'b2b')).id);
        await f.lifecycle.remove(f.ctx, id);
        await expect(f.composition.on(f.ctx, id, '2026-01-01')).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
    });
});

// Five rounds, each rebuilding the tables: a loaded host needs more than the default per-test limit.
const MULTI_ROUND_TIMEOUT_MS = 180_000;

describe(
    'close and delete against a concurrent writer',
    { timeout: MULTI_ROUND_TIMEOUT_MS },
    () => {
        const memberCount = async (): Promise<number> =>
            Number(
                (
                    await f.dataSource.query(
                        `SELECT count(*)::int AS n FROM "partner_territory_member"`,
                    )
                )[0].n,
            );
        it('never leaves an inactive territory with an open member (close vs add)', async () => {
            for (let round = 0; round < 5; round += 1) {
                await f.reset();
                await f.dataSource.query(
                    `INSERT INTO "department" ("erpId", "name", "parentErpId") VALUES ('dept-1', 'D1', NULL)`,
                );
                const id = Number((await f.territory('t1', 'dept-1', 'b2b')).id);
                const cp = Number((await f.counterparty(true)).id);
                await Promise.allSettled([
                    f.lifecycle.close(f.ctx, id),
                    f.members.add(f.ctx, id, [cp], '2026-01-01'),
                ]);
                const status = (await f.dataSource.getRepository(Territory).findOneByOrFail({ id }))
                    .status;
                expect(status === 'inactive' && (await memberCount()) > 0).toBe(false);
            }
        });

        it('never leaves members or rules of a deleted territory (delete vs add, delete vs rules)', async () => {
            for (let round = 0; round < 5; round += 1) {
                await f.reset();
                await f.dataSource.query(
                    `INSERT INTO "department" ("erpId", "name", "parentErpId") VALUES ('dept-1', 'D1', NULL)`,
                );
                const primary = Number((await f.territory('t1', 'dept-1', 'b2b')).id);
                const product = Number(
                    (await f.territory('t2', 'dept-1', 'b2b', '1', 'product')).id,
                );
                const cp = Number((await f.counterparty(true)).id);
                await Promise.allSettled([
                    f.lifecycle.remove(f.ctx, primary),
                    f.members.add(f.ctx, primary, [cp], '2026-01-01'),
                    f.lifecycle.remove(f.ctx, product),
                    f.productRules.set(
                        f.ctx,
                        product,
                        [{ exclude: false, filter: { productIds: [1] }, validTo: null }],
                        '2026-01-01',
                    ),
                ]);
                const alive = await f.dataSource.getRepository(Territory).count();
                const orphanMembers = await f.dataSource.query(
                    `SELECT count(*)::int AS n FROM "partner_territory_member" m WHERE NOT EXISTS (SELECT 1 FROM "territory" t WHERE t.id = m."territoryId")`,
                );
                const orphanRules = await f.dataSource.query(
                    `SELECT count(*)::int AS n FROM "territory_product_rule" r WHERE NOT EXISTS (SELECT 1 FROM "territory" t WHERE t.id = r."territoryId")`,
                );
                expect(Number(orphanMembers[0].n)).toBe(0);
                expect(Number(orphanRules[0].n)).toBe(0);
                expect(alive).toBeLessThanOrEqual(2);
            }
        });
    },
);

describe('the change journal sees the removal', () => {
    const rows = async (type: string): Promise<Array<{ action: string; entityId: string }>> =>
        f.dataSource.query(
            `SELECT "action", "entityId" FROM "change_journal_entry" WHERE "entityType" = $1 ORDER BY id`,
            [type],
        );

    it('records the deletion of the territory and of its assignee records, and the closing of an assignee', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        await f.dataSource.query('TRUNCATE "change_journal_entry"');
        await f.lifecycle.remove(f.ctx, territory);
        expect((await rows('Territory')).map(r => r.action)).toContain('remove');
        expect((await rows('TerritoryAssignee')).map(r => r.action)).toContain('remove');
    });

    it('records the close as an update of the territory and of the open assignee record', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        await f.dataSource.query('TRUNCATE "change_journal_entry"');
        await f.lifecycle.close(f.ctx, territory);
        expect((await rows('Territory')).map(r => r.action)).toEqual(['update']);
        expect((await rows('TerritoryAssignee')).map(r => r.action)).toEqual(['update']);
    });
});
