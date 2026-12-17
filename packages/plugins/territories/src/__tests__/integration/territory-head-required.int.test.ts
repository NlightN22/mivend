import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: a territory always has a head and a responsible person; only the right to assign heads changes the head.
let f: Fixture;
let channelId: string;
let plain: RequestContext;

const input = (over: object = {}): Parameters<Fixture['write']['create']>[1] => ({
    name: 'T',
    departmentErpId: 'dept-1',
    channelId,
    assigneeAdministratorId: '10',
    ...over,
});
const code = (promise: Promise<unknown>): Promise<string | undefined> =>
    promise.then(
        () => undefined,
        (e: { extensions?: { code?: string } }) => e.extensions?.code,
    );

beforeAll(async () => {
    f = await createFixture('territories_head_required');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'D1')`);
    f.state.departments = new Map([
        ['1', 'dept-1'],
        ['10', 'dept-1'],
        ['11', 'dept-1'],
    ]);
    f.state.scope = { kind: 'department', administratorId: '1' };
    f.state.teams.set('1', ['1', '10', '11']);
    channelId = String((await f.channel('b2b')).id);
    plain = { ...f.ctx, userHasPermissions: () => false } as unknown as RequestContext;
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory head and responsible are required', () => {
    it('refuses a create without a responsible person and leaves nothing behind', async () => {
        expect(await code(f.write.create(f.ctx, input({ assigneeAdministratorId: null })))).toBe(
            'TERRITORY_RESPONSIBLE_REQUIRED',
        );
        expect(await f.dataSource.getRepository(Territory).count()).toBe(0);
    });

    it('refuses a create with no head and no caller to default to', async () => {
        f.state.scope = { kind: 'department', administratorId: null as unknown as string };
        expect(await code(f.write.create(f.ctx, input()))).toBe('TERRITORY_HEAD_REQUIRED');
    });

    it('a caller without the right leads what they create and cannot name another head', async () => {
        const created = await f.write.create(plain, input());
        expect(created.headAdministratorId).toBe('1');
        expect(await code(f.write.create(plain, input({ headAdministratorId: '11' })))).toBe(
            'TERRITORY_HEAD_NOT_ALLOWED',
        );
        expect(await f.dataSource.getRepository(Territory).count()).toBe(1);
    });

    it('a holder of the right names another head of the team', async () => {
        const created = await f.write.create(f.ctx, input({ headAdministratorId: '11' }));
        expect(created.headAdministratorId).toBe('11');
    });

    it('an update keeping the head passes for anyone; changing it needs the right', async () => {
        const created = await f.write.create(f.ctx, input());
        const id = Number(created.id);
        expect((await f.write.setHead(plain, id, '1')).headAdministratorId).toBe('1');
        expect(await code(f.write.setHead(plain, id, '11'))).toBe('TERRITORY_HEAD_NOT_ALLOWED');
        expect((await f.write.setHead(f.ctx, id, '11')).headAdministratorId).toBe('11');
        expect(await code(f.write.setHead(f.ctx, id, ''))).toBe('TERRITORY_HEAD_REQUIRED');
    });

    it('an update cannot clear the responsible person', async () => {
        const created = await f.write.create(f.ctx, input());
        const id = Number(created.id);
        expect(await code(f.write.setAssignee(f.ctx, id, ''))).toBe(
            'TERRITORY_RESPONSIBLE_REQUIRED',
        );
        const open = await f.dataSource.getRepository(TerritoryAssignee).find();
        expect(open.map(r => r.administratorId)).toEqual(['10']);
    });
});
