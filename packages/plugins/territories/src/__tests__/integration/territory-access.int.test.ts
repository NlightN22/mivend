import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: visibility is SQL over the territory and its assignee on the day.
let f: Fixture;
let own: number;
let foreign: number;

const assign = (
    territoryId: number,
    administratorId: string,
    validFrom: string,
    validTo: string | null,
): Promise<TerritoryAssignee> =>
    f.dataSource
        .getRepository(TerritoryAssignee)
        .save(new TerritoryAssignee({ territoryId, administratorId, validFrom, validTo }));
const manager = (): void => {
    f.state.scope = { kind: 'own', administratorId: '3' };
};

beforeAll(async () => {
    f = await createFixture('territories_access');
});

beforeEach(async () => {
    await f.reset();
    own = Number((await f.territory('own', 'dept-1', 'b2b')).id);
    foreign = Number((await f.territory('foreign', 'dept-1', 'b2c')).id);
    await assign(own, '3', '2020-01-01', null);
    await assign(foreign, '4', '2020-01-01', null);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory visibility', () => {
    it('a manager sees only the territory served now and the others answer as missing', async () => {
        manager();
        expect((await f.read.get(f.ctx, own))?.currentAssigneeId).toBe('3');
        expect(await f.read.get(f.ctx, foreign)).toBeNull();
        expect(await f.read.members(f.ctx, foreign, undefined)).toEqual({
            items: [],
            totalItems: 0,
        });
        expect(await f.read.assignees(f.ctx, foreign)).toEqual([]);
        expect((await f.read.list(f.ctx, undefined)).items.map(t => t.name)).toEqual(['own']);
    });

    it('the plan composition does not depend on the caller territory visibility', async () => {
        manager();
        expect(await f.read.get(f.ctx, foreign)).toBeNull();
        const composed = await f.composition.on(f.ctx, foreign, '2026-01-01');
        expect(composed).toMatchObject({ name: 'foreign', assigneeAdministratorId: '4' });
    });

    it('a manager keeps the territory until a future end date and loses it after the end', async () => {
        manager();
        await f.dataSource.query(
            `UPDATE "territory_assignee" SET "validTo" = '2999-01-01' WHERE "territoryId" = $1`,
            [own],
        );
        expect(await f.read.get(f.ctx, own)).not.toBeNull();
        await f.dataSource.query(
            `UPDATE "territory_assignee" SET "validTo" = '2021-01-01' WHERE "territoryId" = $1`,
            [own],
        );
        expect(await f.read.get(f.ctx, own)).toBeNull();
    });

    it('a future-dated record is not current: the old one still counts, the filter follows it', async () => {
        await f.dataSource.query(
            `UPDATE "territory_assignee" SET "validTo" = '2999-01-01' WHERE "territoryId" = $1`,
            [own],
        );
        await assign(own, '5', '2999-01-01', null);
        expect((await f.read.get(f.ctx, own))?.currentAssigneeId).toBe('3');
        const byOld = await f.read.list(f.ctx, { filter: { assigneeId: { eq: '3' } } });
        const byNew = await f.read.list(f.ctx, { filter: { assigneeId: { eq: '5' } } });
        expect(byOld.items.map(t => t.name)).toEqual(['own']);
        expect(byNew.items).toEqual([]);
    });

    it('a head sees the territories led or served by the own team, whatever the department', async () => {
        f.state.scope = { kind: 'department', administratorId: '2' };
        expect((await f.read.list(f.ctx, undefined)).totalItems).toBe(0);
        f.state.teams.set('2', ['2', '4']);
        expect((await f.read.list(f.ctx, undefined)).items.map(t => t.name)).toEqual(['foreign']);
        f.state.teams.set('2', ['2', '1']);
        expect((await f.read.list(f.ctx, undefined)).totalItems).toBe(2);
    });

    it('reads the team from the real hierarchy: a subordinate two levels down counts, a territory led outside the team does not', async () => {
        await f.dataSource.query(
            `INSERT INTO "administrator" ("id", "customFieldsErpid") VALUES (2, 'e2'), (4, 'e4'), (5, 'e5'), (9, 'e9')`,
        );
        await f.dataSource.query(
            `INSERT INTO "employee_manager" ("erpId", "managerErpIds") VALUES ('e4', '{e2}'), ('e5', '{e4}'), ('e9', '{e1}')`,
        );
        const led = Number((await f.territory('led', 'dept-9', 'b2b', '2')).id);
        const deep = Number((await f.territory('deep', 'dept-9', 'b2c', '9')).id);
        const outside = Number((await f.territory('outside', 'dept-9', 'b2x', '9')).id);
        await assign(deep, '5', '2020-01-01', null);
        await assign(outside, '9', '2020-01-01', null);
        f.state.realHierarchy = true;
        f.state.scope = { kind: 'department', administratorId: '2' };
        const names = (await f.read.list(f.ctx, undefined)).items.map(t => t.name).sort();
        expect(names).toEqual(['deep', 'foreign', 'led']);
        expect(led).toBeGreaterThan(0);
        expect(outside).toBeGreaterThan(0);
    });

    it('a manager is Forbidden on every mutation of a territory the manager can see', async () => {
        manager();
        const cp = Number((await f.counterparty(true)).id);
        await expect(f.members.add(f.ctx, own, [cp], '2026-01-01')).rejects.toThrow(ForbiddenError);
        await expect(f.members.close(f.ctx, own, [cp], '2026-01-01')).rejects.toThrow(
            ForbiddenError,
        );
        await expect(f.write.setAssignee(f.ctx, own, '3', '2026-01-01')).rejects.toThrow(
            ForbiddenError,
        );
        await expect(
            f.write.create(f.ctx, {
                name: 'x',
                departmentErpId: 'dept-1',
                channelId: String((await f.channel('b2b')).id),
            }),
        ).rejects.toThrow(ForbiddenError);
    });
});
