import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { ILike } from 'typeorm';
import { dropTestSchema } from 'shared';

import { SalesChannel } from '../../entities/sales-channel.entity';
import { Territory } from '../../entities/territory.entity';
import { todayIso } from '../../date-rules';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: assignee history and territory creation.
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
        ['1', 'dept-1'],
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

    it('is a no-op for the same person and refuses unknown managers and ones outside the own team', async () => {
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1', '10', '11']);
        await f.write.setAssignee(f.ctx, territory, '10', '2026-01-01');
        await f.write.setAssignee(f.ctx, territory, '10', '2026-06-01');
        expect(await history()).toHaveLength(1);
        await expect(f.write.setAssignee(f.ctx, territory, '99', '2026-06-01')).rejects.toThrow(
            /Unknown administrator/,
        );
        await expect(f.write.setAssignee(f.ctx, territory, '12', '2026-06-01')).rejects.toThrow(
            /not in your team/,
        );
        await expect(f.write.setAssignee(f.ctx, territory, '13', '2026-06-01')).rejects.toThrow(
            /not in your team/,
        );
    });

    it('corrects a change of the same day and replaces a scheduled record from today', async () => {
        await f.write.setAssignee(f.ctx, territory, '10', '2020-01-01');
        await f.write.setAssignee(f.ctx, territory, '11', '2999-01-01');
        await f.write.setAssignee(f.ctx, territory, '11');
        const today = todayIso();
        expect((await history()).map(r => [r.administratorId, r.validFrom, r.validTo])).toEqual([
            ['10', '2020-01-01', today],
            ['11', today, null],
        ]);
        await f.write.setAssignee(f.ctx, territory, '10');
        expect((await history()).map(r => [r.administratorId, r.validTo])).toEqual([
            ['10', today],
            ['10', null],
        ]);
    });
});

describe('who may be the assignee', () => {
    it('refuses an administrator whose role lacks the assignee right', async () => {
        f.state.notAssignees.add('10');
        await expect(f.write.setAssignee(f.ctx, territory, '10', '2026-01-01')).rejects.toThrow(
            /cannot be the assignee/,
        );
        expect(await history()).toHaveLength(0);
        f.state.notAssignees.clear();
    });
});

describe('territory head', () => {
    it('defaults to the creator, can be named and changed, and must belong to the own team', async () => {
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1', '10', '11']);
        const channelId = String((await f.channel('b2b')).id);
        const base = {
            name: 'H',
            departmentErpId: 'dept-1',
            channelId,
            assigneeAdministratorId: '10',
        };
        expect((await f.write.create(f.ctx, base)).headAdministratorId).toBe('1');
        expect(
            (await f.write.create(f.ctx, { ...base, headAdministratorId: '11' }))
                .headAdministratorId,
        ).toBe('11');
        await expect(f.write.create(f.ctx, { ...base, headAdministratorId: '12' })).rejects.toThrow(
            ForbiddenError,
        );
        expect((await f.write.setHead(f.ctx, territory, '10')).headAdministratorId).toBe('10');
        await expect(f.write.setHead(f.ctx, territory, '13')).rejects.toThrow(/not in your team/);
        expect((await f.read.get(f.ctx, territory))?.headAdministratorId).toBe('10');
    });
});

describe('createTerritory', () => {
    let input: {
        name: string;
        departmentErpId: string;
        channelId: string;
        assigneeAdministratorId: string;
    };

    beforeEach(async () => {
        input = {
            name: 'New',
            departmentErpId: 'dept-1',
            channelId: String((await f.channel('b2b')).id),
            assigneeAdministratorId: '10',
        };
    });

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
        ).rejects.toThrow(/Unknown administrator/);
        expect(await f.dataSource.getRepository(Territory).countBy({ name: 'New' })).toBe(0);
    });

    it('a head leads only a person of the own team, whatever the department, and refuses an unknown department', async () => {
        f.state.scope = { kind: 'department', administratorId: '2' };
        f.state.teams.set('2', ['2', '10']);
        f.state.departments.set('2', null);
        await expect(f.write.create(f.ctx, { ...input, headAdministratorId: '9' })).rejects.toThrow(
            ForbiddenError,
        );
        await expect(
            f.write.create(f.ctx, {
                ...input,
                departmentErpId: 'dept-9',
                headAdministratorId: '2',
            }),
        ).resolves.toMatchObject({ departmentErpId: 'dept-9', headAdministratorId: '2' });
        await expect(
            f.write.create(f.ctx, {
                ...input,
                departmentErpId: 'dept-nope',
                headAdministratorId: '2',
            }),
        ).rejects.toThrow(/Unknown department/);
        f.state.scope = { kind: 'all', administratorId: '1' };
        await expect(
            f.write.create(f.ctx, { ...input, departmentErpId: 'dept-nope' }),
        ).rejects.toThrow(/Unknown department/);
    });
});

describe('sales channels', () => {
    it('refuses a deactivated channel for a new territory and keeps the existing territory', async () => {
        const closed = await f.channel('closed');
        await f.channels.setActive(f.ctx, Number(closed.id), false);
        await expect(
            f.write.create(f.ctx, {
                name: 'N',
                departmentErpId: 'dept-1',
                channelId: String(closed.id),
                assigneeAdministratorId: '10',
            }),
        ).rejects.toThrow(/not active/);
        await f.channels.setActive(f.ctx, Number(closed.id), true);
        await expect(
            f.write.create(f.ctx, {
                name: 'N',
                departmentErpId: 'dept-1',
                channelId: String(closed.id),
                assigneeAdministratorId: '10',
            }),
        ).resolves.toMatchObject({ channelId: Number(closed.id) });
        await f.channels.setActive(f.ctx, Number(closed.id), false);
        expect(await f.dataSource.getRepository(Territory).countBy({ name: 'N' })).toBe(1);
    });

    it('refuses an unknown channel', async () => {
        await expect(
            f.write.create(f.ctx, {
                name: 'N',
                departmentErpId: 'dept-1',
                channelId: '99999',
                assigneeAdministratorId: '10',
            }),
        ).rejects.toThrow(/Unknown sales channel/);
    });

    it('two concurrent creates of one name (any case) give one channel and one refusal', async () => {
        const results = await Promise.allSettled([
            f.channels.create(f.ctx, 'Retail'),
            f.channels.create(f.ctx, ' retail '),
        ]);
        expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        expect(
            await f.dataSource.getRepository(SalesChannel).countBy({ name: ILike('retail') }),
        ).toBe(1);
    });

    it('refuses a rename onto another name ignoring case, allows a case-only rename of itself', async () => {
        const a = await f.channels.create(f.ctx, 'Alpha');
        await f.channels.create(f.ctx, 'Beta');
        await expect(f.channels.rename(f.ctx, Number(a.id), 'BETA')).rejects.toThrow(
            /already exists/,
        );
        await expect(f.channels.rename(f.ctx, Number(a.id), 'ALPHA')).resolves.toMatchObject({
            name: 'ALPHA',
        });
    });

    it('lists only active channels on request and counts territories', async () => {
        const off = await f.channels.create(f.ctx, 'Off');
        await f.channels.setActive(f.ctx, Number(off.id), false);
        const all = await f.channels.list(f.ctx, {});
        expect(all.items.find(c => c.name === 'b2b')?.territoryCount).toBe(1);
        const active = await f.channels.list(f.ctx, { activeOnly: true });
        expect(active.items.map(c => c.name)).toEqual(['b2b']);
    });
});
