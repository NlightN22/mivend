import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: names come with the visible territory, whatever branch the person sits in.
let f: Fixture;

beforeAll(async () => {
    f = await createFixture('territories_names');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "administrator" ("id", "firstName", "lastName", "deletedAt")
         VALUES (7, 'Anna', 'Head', NULL), (8, 'Boris', 'Former', now())`,
    );
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory person names', () => {
    it('names the head and the assignees, a deleted one too, and nothing out of scope', async () => {
        const id = Number((await f.territory('north', 'dept-1', 'b2b', '7')).id);
        await f.dataSource.getRepository(TerritoryAssignee).save(
            new TerritoryAssignee({
                territoryId: id,
                administratorId: '8',
                validFrom: '2020-01-01',
                validTo: null,
            }),
        );
        expect(await f.read.get(f.ctx, id)).toMatchObject({
            headName: 'Anna Head',
            currentAssigneeName: 'Boris Former',
        });
        expect((await f.read.assignees(f.ctx, id)).map(a => a.administratorName)).toEqual([
            'Boris Former',
        ]);
        f.state.scope = { kind: 'own', administratorId: '3' };
        expect(await f.read.get(f.ctx, id)).toBeNull();
        expect(await f.read.assignees(f.ctx, id)).toEqual([]);
    });

    it('leaves the name empty for an unknown administrator', async () => {
        const id = Number((await f.territory('south', 'dept-1', 'b2b', '99')).id);
        expect(await f.read.get(f.ctx, id)).toMatchObject({
            headName: '',
            currentAssigneeName: null,
        });
    });
});
