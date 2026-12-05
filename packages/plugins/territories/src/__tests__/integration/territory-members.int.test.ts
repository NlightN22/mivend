import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { todayIso } from '../../date-rules';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the unique indexes, the channel lock, the close rule and the counterparty scope are decided in SQL.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;

const rowsOf = async (counterpartyId: number, channel: string): Promise<TerritoryMember[]> =>
    f.dataSource
        .getRepository(TerritoryMember)
        .findBy({ counterpartyId, channelId: Number((await f.channel(channel)).id) });

beforeAll(async () => {
    f = await createFixture('territories_members');
});

beforeEach(async () => {
    await f.reset();
    b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
    b2bB = Number((await f.territory('b', 'dept-1', 'b2b')).id);
    b2c = Number((await f.territory('c', 'dept-1', 'b2c')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory members', () => {
    it('adds a counterparty once per channel and allows another channel', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bA, [cp], '2026-01-01');
        await expect(f.members.add(f.ctx, b2bB, [cp], '2026-01-01')).rejects.toThrow(
            /already in a territory/,
        );
        await f.members.add(f.ctx, b2c, [cp], '2026-01-01');
        expect(await rowsOf(cp, 'b2b')).toHaveLength(1);
    });

    it('refuses an inactive counterparty on add', async () => {
        const cp = Number((await f.counterparty(false)).id);
        await expect(f.members.add(f.ctx, b2bA, [cp], '2026-01-01')).rejects.toThrow(/Inactive/);
    });

    it('closes then reopens from the same date without a gap or an overlap', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bA, [cp], '2026-01-01');
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = false');
        await f.members.close(f.ctx, b2bA, [cp], '2026-03-01');
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = true');
        await f.members.add(f.ctx, b2bB, [cp], '2026-03-01');
        await expect(f.members.add(f.ctx, b2bA, [cp], '2026-02-01')).rejects.toThrow();
        const rows = await rowsOf(cp, 'b2b');
        expect(rows.map(r => [r.territoryId, r.validFrom, r.validTo])).toEqual(
            expect.arrayContaining([
                [b2bA, '2026-01-01', '2026-03-01'],
                [b2bB, '2026-03-01', null],
            ]),
        );
    });

    it('refuses to close an active counterparty and one that is not a current member', async () => {
        const active = Number((await f.counterparty(true)).id);
        const other = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bA, [active, other], '2026-01-01');
        await expect(f.members.close(f.ctx, b2bA, [active], '2026-02-01')).rejects.toThrow(
            /only be moved/,
        );
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = false');
        await expect(f.members.close(f.ctx, b2bB, [active], '2026-02-01')).rejects.toThrow(
            /Not current members/,
        );
        await f.members.close(f.ctx, b2bA, [active], '2026-02-01');
        expect((await rowsOf(active, 'b2b'))[0].validTo).toBe('2026-02-01');
    });

    it('one concurrent writer wins when two territories add the same counterparty', async () => {
        const cp = Number((await f.counterparty(true)).id);
        const results = await Promise.allSettled([
            f.members.add(f.ctx, b2bA, [cp], '2026-01-01'),
            f.members.add(f.ctx, b2bB, [cp], '2026-01-01'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failure = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(String(failure.reason)).toMatch(/already in a territory/);
        expect(await rowsOf(cp, 'b2b')).toHaveLength(1);
    });

    it('answers an invisible counterparty exactly like an unknown one and discloses nothing', async () => {
        const mine = Number((await f.counterparty(true)).id);
        const foreign = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bB, [foreign], '2026-01-01');
        f.state.scope = { kind: 'department', administratorId: '2' };
        f.state.teams.set('2', ['2', '1']);
        f.state.visible = [mine];
        const unknown = await f.members.add(f.ctx, b2bA, [9999], '2026-01-01').catch(e => e);
        const invisibleTaken = await f.members
            .add(f.ctx, b2bA, [foreign], '2026-01-01')
            .catch(e => e);
        expect(invisibleTaken.message).toBe(unknown.message);
        expect(invisibleTaken.message).toBe('Unknown counterparty');
        await f.members.add(f.ctx, b2bA, [mine], '2026-01-01');
        expect(await rowsOf(foreign, 'b2b')).toHaveLength(1);
    });

    it('a head whose team does not lead the territory gets the not-found answer', async () => {
        const cp = Number((await f.counterparty(true)).id);
        f.state.scope = { kind: 'department', administratorId: '2' };
        await expect(f.members.add(f.ctx, b2bA, [cp], '2026-01-01')).rejects.toThrow(
            'error.entity-with-id-not-found',
        );
        await expect(f.members.close(f.ctx, b2bA, [cp], '2026-02-01')).rejects.toThrow(
            'error.entity-with-id-not-found',
        );
    });

    it('a manager who serves the territory reads it but is Forbidden to change it', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.dataSource.getRepository(TerritoryAssignee).save(
            new TerritoryAssignee({
                territoryId: b2bA,
                administratorId: '3',
                validFrom: '2020-01-01',
                validTo: null,
            }),
        );
        f.state.scope = { kind: 'own', administratorId: '3' };
        await expect(f.members.add(f.ctx, b2bA, [cp], '2026-01-01')).rejects.toThrow(
            ForbiddenError,
        );
        await expect(f.members.close(f.ctx, b2bA, [cp], '2026-02-01')).rejects.toThrow(
            ForbiddenError,
        );
    });
});

describe('database invariants', () => {
    it('allows one open member per counterparty and channel and one open assignee per territory', async () => {
        const cp = Number((await f.counterparty(true)).id);
        const repo = f.dataSource.getRepository(TerritoryMember);
        const channelId = Number((await f.channel('b2b')).id);
        const row = (territoryId: number): TerritoryMember =>
            new TerritoryMember({
                territoryId,
                counterpartyId: cp,
                channelId,
                validFrom: '2026-01-01',
                validTo: null,
            });
        await repo.save(row(b2bA));
        await expect(repo.save(row(b2bB))).rejects.toThrow(/IDX_territory_member_open/);
        const assignees = f.dataSource.getRepository(TerritoryAssignee);
        const person = (administratorId: string, validFrom: string): TerritoryAssignee =>
            new TerritoryAssignee({ territoryId: b2bA, administratorId, validFrom, validTo: null });
        await assignees.save(person('7', '2026-01-01'));
        await expect(assignees.save(person('8', '2026-02-01'))).rejects.toThrow(
            /IDX_territory_assignee_open/,
        );
    });
});

describe('dates nobody picks', () => {
    it('adds primary and product members from today and keeps the history of an earlier one', async () => {
        const cp = Number((await f.counterparty(true)).id);
        const product = Number((await f.territory('range', 'dept-1', 'b2b', '1', 'product')).id);
        expect((await f.members.add(f.ctx, b2bA, [cp]))[0].validFrom).toBe(todayIso());
        expect((await f.members.add(f.ctx, product, [cp]))[0].validFrom).toBe(todayIso());
        const rows = (): Promise<unknown[]> =>
            f.dataSource.query(
                `SELECT "validFrom"::text AS "from", "validTo"::text AS "to" FROM territory_member
                 WHERE kind = 'product' ORDER BY "validFrom"`,
            );
        // Added and closed on one day: a correction, it never covered a day.
        await f.members.close(f.ctx, product, [cp]);
        expect(await rows()).toEqual([]);
        await f.members.add(f.ctx, product, [cp], '2026-01-01');
        await f.members.close(f.ctx, product, [cp]);
        await f.members.add(f.ctx, product, [cp]);
        expect(await rows()).toEqual([
            { from: '2026-01-01', to: todayIso() },
            { from: todayIso(), to: null },
        ]);
    });
});
