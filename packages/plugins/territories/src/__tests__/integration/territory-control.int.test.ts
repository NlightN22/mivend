import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the unique pair makes a repeated set a no-op, and the picker reads the ERP group mirror.
let f: Fixture;
let b2b: number;

beforeAll(async () => {
    f = await createFixture('territories_control');
});

beforeEach(async () => {
    await f.reset();
    b2b = Number((await f.channel('b2b')).id);
    await f.watch('grp-9', 'b2c');
    await f.dataSource.query('TRUNCATE "territory_control" RESTART IDENTITY');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory control', () => {
    it('watches a pair once however often it is set, and stops on unset', async () => {
        await f.controls.set(f.ctx, 'grp-9', b2b, true);
        await f.controls.set(f.ctx, 'grp-9', b2b, true);
        expect(await f.controls.list(f.ctx)).toEqual([
            {
                groupErpId: 'grp-9',
                groupName: 'Group grp-9',
                channelId: String(b2b),
                channelName: 'b2b',
            },
        ]);
        await f.controls.set(f.ctx, 'grp-9', b2b, false);
        await f.controls.set(f.ctx, 'grp-9', b2b, false);
        expect(await f.controls.list(f.ctx)).toEqual([]);
    });

    it('refuses an unknown group, an unknown channel and a deactivated channel', async () => {
        await expect(f.controls.set(f.ctx, 'nope', b2b, true)).rejects.toThrow();
        await expect(f.controls.set(f.ctx, 'grp-9', 9999, true)).rejects.toThrow();
        await f.channel('b2b', false);
        await expect(f.controls.set(f.ctx, 'grp-9', b2b, true)).rejects.toThrow(/not active/);
    });

    it('survives concurrent sets of the same pair with one row', async () => {
        await Promise.all([1, 2, 3, 4].map(() => f.controls.set(f.ctx, 'grp-9', b2b, true)));
        expect(await f.controls.list(f.ctx)).toHaveLength(1);
    });

    it('lists the groups for the picker with a search', async () => {
        expect(await f.controls.groups(f.ctx, { search: 'grp-9' })).toEqual([
            { erpId: 'grp-9', name: 'Group grp-9', path: '', counterparties: 0 },
        ]);
        expect(await f.controls.groups(f.ctx, { search: 'zzz' })).toEqual([]);
    });

    it('returns every group when no take is given, and honours a take', async () => {
        for (let i = 0; i < 60; i++) await f.watch(`bulk-${i}`, 'b2c');
        expect((await f.controls.groups(f.ctx, null)).length).toBeGreaterThan(60);
        expect(await f.controls.groups(f.ctx, { take: 5 })).toHaveLength(5);
    });

    it('shows the path of ancestors and counts the counterparties of a group and its subgroups', async () => {
        const groups = f.dataSource.getRepository(CounterpartyGroupErp);
        const make = (erpId: string, parentId: string | null): Promise<unknown> =>
            groups.save(
                Object.assign(new CounterpartyGroupErp(), { erpId, name: erpId, parentId }),
            );
        await make('p-root', null);
        await make('p-mid', 'p-root');
        await make('p-leaf', 'p-mid');
        await f.counterparty(true, 'dept-1', 'p-mid');
        await f.counterparty(true, 'dept-1', 'p-leaf');
        await f.counterparty(false, 'dept-1', 'p-leaf');
        const rows = await f.controls.groups(f.ctx, { search: 'p-' });
        const by = (id: string): { path: string; counterparties: number } | undefined =>
            rows.find(r => r.erpId === id);
        expect(by('p-root')).toMatchObject({ path: '', counterparties: 2 });
        expect(by('p-mid')).toMatchObject({ path: 'p-root', counterparties: 2 });
        expect(by('p-leaf')).toMatchObject({ path: 'p-root › p-mid', counterparties: 1 });
    });
});
