import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestConnection, dropTestSchema } from 'shared';

import { AdministratorDirectory } from '../../administrator-directory';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: creation with the numeric ids the API decodes, and the head candidate query.
let f: Fixture;

beforeAll(async () => {
    f = await createFixture('territories_create_assignee');
    await f.dataSource.query(
        `ALTER TABLE "administrator" ADD "firstName" varchar, ADD "lastName" varchar`,
    );
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name", "parentErpId") VALUES ('dept-1', 'D1', NULL)`,
    );
    f.state.departments = new Map([
        ['1', 'dept-1'],
        ['10', 'dept-1'],
        ['12', 'dept-1'],
    ]);
    f.state.scope = { kind: 'department', administratorId: '1' };
    f.state.teams.set('1', ['1', '10']);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('createTerritory with numeric ids', () => {
    it('creates with a subordinate as assignee and refuses a stranger leaving nothing', async () => {
        const base = {
            name: 'N',
            departmentErpId: 'dept-1',
            channelId: String((await f.channel('b2b')).id),
        };
        const created = await f.write.create(f.ctx, {
            ...base,
            headAdministratorId: 1,
            assigneeAdministratorId: 10,
        });
        expect(created.headAdministratorId).toBe('1');
        const assignees = f.dataSource.getRepository(TerritoryAssignee);
        expect((await assignees.find()).map(r => r.administratorId)).toEqual(['10']);
        await expect(
            f.write.create(f.ctx, { ...base, name: 'S', assigneeAdministratorId: 12 }),
        ).rejects.toThrow(/not in your team/);
        expect(await assignees.count()).toBe(1);
    });
});

describe('head candidates', () => {
    it('lists the live administrators of the team, and all of them without a team limit', async () => {
        await f.dataSource.query(
            `INSERT INTO "administrator" ("id", "firstName", "lastName", "deletedAt") VALUES
             (1, 'Ann', 'Head', NULL), (10, 'Bob', 'Sub', NULL), (11, 'Cid', 'Gone', now()), (12, 'Dee', 'Other', NULL)`,
        );
        const directory = new AdministratorDirectory(createTestConnection(f.dataSource));
        expect(await directory.people(f.ctx, ['1', '10', '11'])).toEqual([
            { id: '1', name: 'Ann Head' },
            { id: '10', name: 'Bob Sub' },
        ]);
        expect((await directory.people(f.ctx, null)).map(p => p.id)).toEqual(['1', '10', '12']);
    });
});
