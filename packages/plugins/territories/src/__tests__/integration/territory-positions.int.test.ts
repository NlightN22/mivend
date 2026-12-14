import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: position holders, vacancies and the vacancy worklist scope.
let f: Fixture;
let north: number;
let south: number;

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);
const names = async (filter?: Record<string, unknown>): Promise<string[]> =>
    (await f.positions.read.vacancies(f.ctx, { filter })).items.map(v => v.positionName);

// A position reporting to nobody, held by the person.
const holdPosition = async (administratorId: string): Promise<number> => {
    const [{ id }] = await sql<{ id: number }>(
        `INSERT INTO "staff_position" ("uuid", "name", "administratorId") VALUES (gen_random_uuid(), 'Admin ' || $1::text, $1::text) RETURNING "id"`,
        [administratorId],
    );
    await sql(
        `INSERT INTO "staff_position_holder" ("uuid", "positionId", "administratorId", "validFrom") VALUES (gen_random_uuid(), $1, $2, '2020-01-01')`,
        [id, administratorId],
    );
    return Number(id);
};

beforeAll(async () => {
    f = await createFixture('territory_positions');
});

beforeEach(async () => {
    await f.reset();
    await sql(
        `INSERT INTO "department" ("erpId", "name", "parentErpId") VALUES ('dept-1', 'D1', NULL)`,
    );
    f.state.departments = new Map(['1', '2', '3', '4', '5'].map(id => [id, 'dept-1']));
    f.state.scope = { kind: 'all', administratorId: '1' };
    north = Number((await f.territory('north', 'dept-1', 'b2b', '1')).id);
    south = Number((await f.territory('south', 'dept-1', 'b2b', '2')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('position holders', () => {
    it('a vacated position keeps the territory and shows as a vacancy until somebody is appointed', async () => {
        const position = await holdPosition('3');
        await f.positions.assign(f.ctx, north, position);
        expect(await names()).toEqual([]);
        await f.positions.write.setHolder(f.ctx, position, null);
        expect((await f.read.get(f.ctx, north))?.currentPositionId).toBe(String(position));
        expect(await f.read.get(f.ctx, north)).toMatchObject({
            assigneeVacant: true,
            currentAssigneeId: null,
        });
        expect(await names()).toEqual(['Admin 3']);
        await f.positions.write.setHolder(f.ctx, position, '4');
        expect(await names()).toEqual([]);
        expect((await f.read.get(f.ctx, north))?.currentAssigneeId).toBe('4');
        const assignees = await f.read.assignees(f.ctx, north);
        expect(assignees).toHaveLength(1);
        expect(assignees[0]).toMatchObject({ vacant: false, administratorId: '4' });
    });

    it('earlier days of a territory keep the earlier holder when the position changes', async () => {
        const position = await holdPosition('3');
        await f.positions.assign(f.ctx, north, position);
        await sql(`UPDATE territory_assignee SET "validFrom" = '2020-01-01'`);
        await f.positions.write.setHolder(f.ctx, position, null);
        const rows = await sql(
            `SELECT "administratorId", "validTo" IS NULL AS open FROM territory_assignee ORDER BY "validFrom"`,
        );
        expect(rows).toEqual([
            { administratorId: '3', open: false },
            { administratorId: null, open: true },
        ]);
    });

    it('refuses a person who holds another position and the same holder twice', async () => {
        const first = await holdPosition('3');
        const second = Number((await f.positions.write.create(f.ctx, { name: 'Open' })).id);
        await expect(f.positions.write.setHolder(f.ctx, second, '3')).rejects.toThrow(
            /holds another position/,
        );
        await expect(f.positions.write.setHolder(f.ctx, first, '3')).rejects.toThrow(
            /already holds/,
        );
    });

    it('two concurrent appointments leave one open holder and no overlap', async () => {
        const position = Number((await f.positions.write.create(f.ctx, { name: 'Open' })).id);
        const results = await Promise.allSettled([
            f.positions.write.setHolder(f.ctx, position, '4'),
            f.positions.write.setHolder(f.ctx, position, '5'),
        ]);
        expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
        const rows = await sql(
            `SELECT "administratorId", "validTo" FROM staff_position_holder WHERE "positionId" = $1`,
            [position],
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].validTo).toBeNull();
    });
});

describe('the vacancy worklist', () => {
    const vacantFor = async (territory: number, head: string): Promise<number> => {
        const position = await holdPosition(head);
        await f.positions.assign(f.ctx, territory, position);
        await f.positions.write.setHolder(f.ctx, position, null);
        return position;
    };

    it('a head sees the vacancies of the own subtree only, a manager none', async () => {
        await vacantFor(north, '3');
        await vacantFor(south, '4');
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1', '3']);
        expect(await names()).toEqual(['Admin 3']);
        f.state.scope = { kind: 'department', administratorId: '2' };
        f.state.teams.set('2', ['2', '4']);
        expect(await names()).toEqual(['Admin 4']);
        f.state.scope = { kind: 'all', administratorId: '1' };
        expect((await names()).sort()).toEqual(['Admin 3', 'Admin 4']);
        f.state.scope = { kind: 'own', administratorId: '3' };
        await expect(f.positions.read.vacancies(f.ctx, {})).rejects.toThrow(ForbiddenError);
    });

    it('lists a position once with its territories and skips closed territories and held positions', async () => {
        const position = await vacantFor(north, '3');
        await f.positions.assign(f.ctx, south, position);
        const [row] = (await f.positions.read.vacancies(f.ctx, {})).items;
        expect(row).toMatchObject({ territoryCount: 2, territoryNames: ['north', 'south'] });
        await sql(`UPDATE territory SET status = 'inactive' WHERE id = $1`, [south]);
        expect((await f.positions.read.vacancies(f.ctx, {})).items[0].territoryCount).toBe(1);
        await sql(`UPDATE territory SET status = 'inactive' WHERE id = $1`, [north]);
        expect(await names()).toEqual([]);
    });

    it('filters by the position name and by the territory head, and rejects hostile input', async () => {
        await vacantFor(north, '3');
        await vacantFor(south, '4');
        expect(await names({ positionName: { contains: '4' } })).toEqual(['Admin 4']);
        expect(await names({ headId: { eq: '1' } })).toEqual(['Admin 3']);
        expect(await names({ positionName: { contains: "x' OR 1=1 --" } })).toEqual([]);
    });

    it('a head cannot pick or change a position outside the own area', async () => {
        const outside = await holdPosition('5');
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1', '3']);
        await expect(f.positions.assign(f.ctx, north, outside)).rejects.toThrow(
            /outside your area/,
        );
        await expect(f.positions.write.setHolder(f.ctx, outside, '3')).rejects.toThrow(
            /outside your area/,
        );
    });

    it('a head cannot replace a holder from outside the own team', async () => {
        const position = await holdPosition('5');
        await sql(`UPDATE staff_position SET "headAdministratorId" = '1' WHERE id = $1`, [
            position,
        ]);
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1', '3']);
        await expect(f.positions.write.setHolder(f.ctx, position, null)).rejects.toThrow(
            /not in your team/,
        );
    });
});
