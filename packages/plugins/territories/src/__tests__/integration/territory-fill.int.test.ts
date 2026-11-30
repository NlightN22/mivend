import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { TerritoryMember } from '../../entities/territory-member.entity';
import { MEMBER_BATCH_LIMIT } from '../../territory-member.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the preview and the confirm share one query, the taken rule is decided in SQL under the channel lock.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;

const countIn = (territoryId: number): Promise<number> =>
    f.dataSource.getRepository(TerritoryMember).countBy({ territoryId });

beforeAll(async () => {
    f = await createFixture('territories_fill');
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

describe('territory fill by filters', () => {
    it('previews the active matches and marks those already in the channel', async () => {
        const taken = Number((await f.counterparty(true)).id);
        await f.counterparty(true);
        await f.counterparty(false);
        await f.members.add(f.ctx, b2bB, [taken], '2026-01-01');
        const preview = await f.fill.preview(f.ctx, b2bA, {}, {});
        expect(preview).toMatchObject({ totalMatching: 2, addableCount: 1, takenCount: 1 });
        expect(preview.items.filter(i => i.takenInChannel).map(i => i.id)).toEqual([String(taken)]);
        expect(await countIn(b2bA)).toBe(0);
    });

    it('does not mark a counterparty that sits in another channel', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2c, [cp], '2026-01-01');
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).addableCount).toBe(1);
    });

    it('adds only the addable ones on confirm and leaves the taken ones where they are', async () => {
        const taken = Number((await f.counterparty(true)).id);
        await f.counterparty(true);
        await f.counterparty(true);
        await f.members.add(f.ctx, b2bB, [taken], '2026-01-01');
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 2, '2026-02-01')).toBe(2);
        expect(await countIn(b2bA)).toBe(2);
        expect(await countIn(b2bB)).toBe(1);
    });

    it('refuses a confirm when the set changed since the preview', async () => {
        await f.counterparty(true);
        await expect(f.fill.confirm(f.ctx, b2bA, {}, 2)).rejects.toThrow(/preview again/);
        expect(await countIn(b2bA)).toBe(0);
    });

    it('stays inside the caller counterparty scope', async () => {
        const visible = Number((await f.counterparty(true)).id);
        await f.counterparty(true);
        f.state.visible = [visible];
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).totalMatching).toBe(1);
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 1)).toBe(1);
    });

    it('refuses a head outside the territory department scope', async () => {
        f.state.scope = { kind: 'department', administratorId: '2', departmentId: 'dept-9' };
        await expect(f.fill.preview(f.ctx, b2bA, {}, {})).rejects.toThrow();
        f.state.scope = { kind: 'own', administratorId: '2' };
        await expect(f.fill.confirm(f.ctx, b2bA, {}, 0)).rejects.toThrow();
    });

    it('counts the taken ones as of the chosen start day, like the confirm', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bB, [cp], '2026-01-01');
        await f.dataSource
            .getRepository(TerritoryMember)
            .update({ counterpartyId: cp }, { validTo: '2026-03-01' });
        expect((await f.fill.preview(f.ctx, b2bA, {}, {}, '2026-02-01')).addableCount).toBe(0);
        expect((await f.fill.preview(f.ctx, b2bA, {}, {}, '2026-03-01')).addableCount).toBe(1);
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 1, '2026-03-01')).toBe(1);
    });

    it('refuses an expected count over the batch limit before querying', async () => {
        await f.counterparty(true);
        await expect(f.fill.confirm(f.ctx, b2bA, {}, MEMBER_BATCH_LIMIT + 1)).rejects.toThrow(
            /at most/,
        );
        expect(await countIn(b2bA)).toBe(0);
    });

    it('lets one of two concurrent fills win and the other fail', async () => {
        await f.counterparty(true);
        const results = await Promise.allSettled([
            f.fill.confirm(f.ctx, b2bA, {}, 1),
            f.fill.confirm(f.ctx, b2bB, {}, 1),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
        expect((await countIn(b2bA)) + (await countIn(b2bB))).toBe(1);
    });
});
