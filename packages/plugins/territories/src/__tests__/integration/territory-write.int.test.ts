import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: assignee history, territory creation and the orphan query.
let f: Fixture;
let territory: number;

const history = (): Promise<TerritoryAssignee[]> =>
    f.dataSource.getRepository(TerritoryAssignee).find({ order: { id: 'ASC' } });

beforeAll(async () => {
    f = await createFixture('territories_write');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name", "parentErpId") VALUES ('dept-1', 'D1', NULL), ('dept-sub', 'D1 sub', 'dept-1'), ('dept-9', 'D9', NULL)`,
    );
    f.state.departments = new Map([
        ['10', 'dept-1'],
        ['11', 'dept-sub'],
        ['12', 'dept-9'],
        ['13', null],
    ]);
    territory = Number((await f.territory('t1', 'dept-1', 'b2b')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('setTerritoryAssignee', () => {
    it('closes the old record and opens the new one from the same date', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        await f.write.setAssignee(f.ctx, territory, '11', '2026-04-01');
        expect((await history()).map(r => [r.administratorId, r.validFrom, r.validTo])).toEqual([
            ['10', '2026-01-01', '2026-04-01'],
            ['11', '2026-04-01', null],
        ]);
    });

    it('is a no-op for the same person and refuses unknown, foreign or department-less managers', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        await f.write.setAssignee(f.ctx, territory, '10', '2026-06-01');
        expect(await history()).toHaveLength(1);
        await expect(f.write.setAssignee(f.ctx, territory, '99', '2026-06-01')).rejects.toThrow(
            /Unknown manager/,
        );
        await expect(f.write.setAssignee(f.ctx, territory, '12', '2026-06-01')).rejects.toThrow(
            /not in the department/,
        );
        await expect(f.write.setAssignee(f.ctx, territory, '13', '2026-06-01')).rejects.toThrow(
            /not in the department/,
        );
        await expect(f.write.setAssignee(f.ctx, territory, '11', '2026-01-01')).rejects.toThrow(
            /after the start/,
        );
    });
});

describe('createTerritory', () => {
    const input = { name: 'New', departmentErpId: 'dept-1', channel: 'b2b' };

    it('two concurrent creates with one name give two territories with their own uuids and assignees', async () => {
        const results = await Promise.all([
            f.write.create(f.ctx, {
                ...input,
                assigneeAdministratorId: '10',
                validFrom: '2026-01-01',
            }),
            f.write.create(f.ctx, {
                ...input,
                assigneeAdministratorId: '11',
                validFrom: '2026-01-01',
            }),
        ]);
        expect(new Set(results.map(t => t.uuid)).size).toBe(2);
        expect(await f.dataSource.getRepository(Territory).countBy({ name: 'New' })).toBe(2);
        expect(await history()).toHaveLength(2);
    });

    it('leaves no territory behind when the assignee is refused', async () => {
        await expect(
            f.write.create(f.ctx, { ...input, assigneeAdministratorId: 'nobody' }),
        ).rejects.toThrow(/Unknown manager/);
        expect(await f.dataSource.getRepository(Territory).countBy({ name: 'New' })).toBe(0);
    });

    it('refuses a department outside the scope and an unknown one', async () => {
        f.state.scope = { kind: 'department', administratorId: '2', departmentId: 'dept-1' };
        await expect(
            f.write.create(f.ctx, { ...input, departmentErpId: 'dept-9' }),
        ).rejects.toThrow(ForbiddenError);
        await expect(
            f.write.create(f.ctx, { ...input, departmentErpId: 'dept-nope' }),
        ).rejects.toThrow(ForbiddenError);
        f.state.scope = { kind: 'all', administratorId: '1' };
        await expect(
            f.write.create(f.ctx, { ...input, departmentErpId: 'dept-nope' }),
        ).rejects.toThrow(/Unknown department/);
    });
});

describe('counterpartiesWithoutTerritory', () => {
    it('lists active counterparties with no current member in the channel and drops them after add', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.counterparty(false);
        const before = await f.read.counterpartiesWithoutTerritory(f.ctx, 'b2b', undefined);
        expect(before.items.map(i => i.id)).toEqual([String(cp)]);
        await f.members.add(f.ctx, territory, [cp], '2026-01-01');
        expect(
            (await f.read.counterpartiesWithoutTerritory(f.ctx, 'b2b', undefined)).totalItems,
        ).toBe(0);
        expect(
            (await f.read.counterpartiesWithoutTerritory(f.ctx, 'b2c', undefined)).totalItems,
        ).toBe(1);
    });
});
