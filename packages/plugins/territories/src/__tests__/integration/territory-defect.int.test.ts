import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the worklist of territories saved before head and responsible became required.
let f: Fixture;

beforeAll(async () => {
    f = await createFixture('territories_defects');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'D1')`);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const assignee = (territory: number, to: string | null = null): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom", "validTo") VALUES (gen_random_uuid(), $1, '10', '2020-01-01', $2)`,
        [territory, to],
    );

describe('territories without head or responsible', () => {
    it('lists active territories with a blank head or no current assignee, with what is missing', async () => {
        const ok = Number((await f.territory('ok', 'dept-1', 'b2b', '1')).id);
        const noResponsible = Number((await f.territory('no-resp', 'dept-1', 'b2b', '1')).id);
        const noHead = Number((await f.territory('no-head', 'dept-1', 'b2b', ' ')).id);
        const ended = Number((await f.territory('ended', 'dept-1', 'b2b', '1')).id);
        const closed = Number((await f.territory('closed', 'dept-1', 'b2b', ' ')).id);
        await f.dataSource.query(`UPDATE "territory" SET "status" = 'closed' WHERE id = ${closed}`);
        await assignee(ok);
        await assignee(noHead);
        await assignee(ended, '2020-02-01');
        const list = await f.defects.withoutHeadOrResponsible(f.ctx, {});
        expect(list.totalItems).toBe(3);
        expect(
            Object.fromEntries(
                list.items.map(i => [i.name, [i.headMissing, i.responsibleMissing]]),
            ),
        ).toEqual({
            'no-resp': [false, true],
            'no-head': [true, false],
            ended: [false, true],
        });
        expect(list.items.map(i => i.id)).toEqual([noResponsible, noHead, ended].map(String));
        expect(list.items[0].channelName).toBe('b2b');
    });

    it('pages, and shows a head only the territories of the own team', async () => {
        const mine = Number((await f.territory('mine', 'dept-1', 'b2b', '10')).id);
        await f.territory('other', 'dept-1', 'b2b', '99');
        expect((await f.defects.withoutHeadOrResponsible(f.ctx, { take: 1 })).items).toHaveLength(
            1,
        );
        expect((await f.defects.withoutHeadOrResponsible(f.ctx, { take: 0 })).totalItems).toBe(2);
        f.state.teams.set('2', ['2', '10']);
        f.state.scope = { kind: 'department', administratorId: '2' };
        const scoped = await f.defects.withoutHeadOrResponsible(f.ctx, {});
        expect(scoped.items.map(i => i.id)).toEqual([String(mine)]);
    });
});
