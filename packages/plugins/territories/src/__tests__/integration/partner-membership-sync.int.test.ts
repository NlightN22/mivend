import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, scopedLockKey } from 'shared';

import { todayIso } from '../../date-rules';
import { channelLockKey } from '../../member-limits';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: merge and split run under the partner locks and then every channel lock, like the structure service.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;
let source: number;
let target: number;

const rows = (partnerId: number): Promise<PartnerTerritoryMember[]> =>
    f.dataSource
        .getRepository(PartnerTerritoryMember)
        .find({ where: { partnerId }, order: { id: 'ASC' } });
const live = async (partnerId: number): Promise<PartnerTerritoryMember[]> =>
    (await rows(partnerId)).filter(r => r.validTo === null || r.validTo > todayIso());
const aged = (): Promise<unknown> =>
    f.dataSource.query(`UPDATE partner_territory_member SET "validFrom" = '2020-01-01'`);
const merge = (): Promise<void> =>
    f.partners.structure(f.ctx, [source, target], tx => f.partners.sync.merge(tx, source, target));

beforeAll(async () => {
    f = await createFixture('territories_membership_sync', { mirror: false });
});

beforeEach(async () => {
    await f.reset();
    b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
    b2bB = Number((await f.territory('b', 'dept-1', 'b2b')).id);
    b2c = Number((await f.territory('c', 'dept-1', 'b2c')).id);
    source = Number((await f.partners.partner('source')).id);
    target = Number((await f.partners.partner('target')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('merge', () => {
    it('moves the members the target lacks and ends the source ones today', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await aged();
        await merge();
        expect((await live(target)).map(r => [r.territoryId, r.validFrom])).toEqual([
            [b2bA, todayIso()],
        ]);
        expect(await live(source)).toEqual([]);
        expect((await rows(source)).every(r => r.validTo === todayIso())).toBe(true);
    });

    it('withdraws a source member that started today instead of leaving an empty period', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await merge();
        expect(await rows(source)).toEqual([]);
        expect((await live(target)).map(r => r.territoryId)).toEqual([b2bA]);
    });

    it('refuses a merge when the target holds a primary territory of another channel', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await f.partners.members.add(f.ctx, b2c, [target]);
        await aged();
        await expect(merge()).rejects.toThrow(/different territories/);
        expect((await live(source)).map(r => r.territoryId)).toEqual([b2bA]);
    });

    it('keeps one member when both partners are in the same territory', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source, target]);
        await aged();
        await merge();
        expect((await live(target)).map(r => r.territoryId)).toEqual([b2bA]);
        expect(await live(source)).toEqual([]);
    });

    it('refuses different territories of one channel and changes nothing', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await f.partners.members.add(f.ctx, b2bB, [target]);
        await aged();
        await expect(merge()).rejects.toThrow(/different territories of channel/);
        expect((await live(source)).map(r => r.territoryId)).toEqual([b2bA]);
        expect((await live(target)).map(r => r.territoryId)).toEqual([b2bB]);
    });

    it('does nothing for a source without members', async () => {
        await f.partners.members.add(f.ctx, b2bA, [target]);
        await merge();
        expect((await rows(target)).length).toBe(1);
    });

    it('a concurrent add of the target and the merge leave one open primary member per channel', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await aged();
        const results = await Promise.allSettled([
            merge(),
            f.partners.members.add(f.ctx, b2bB, [target]),
        ]);
        const primary = (await live(target)).filter(r => r.kind === 'primary');
        expect(primary).toHaveLength(1);
        const merged = results[0].status === 'fulfilled';
        expect(results.filter(r => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
        expect((await live(source)).length).toBe(merged ? 0 : 1);
        if (!merged) expect(primary[0].territoryId).toBe(b2bB);
        else expect([b2bA, b2bB]).toContain(primary[0].territoryId);
    });

    it('a concurrent close of the source member and the merge never leave a live source member beside a merged one', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await aged();
        await Promise.allSettled([merge(), f.partners.members.close(f.ctx, b2bA, [source])]);
        expect(await live(source)).toEqual([]);
        expect((await live(target)).length).toBeLessThanOrEqual(1);
    });
});

// Holds one channel lock in another session while the structure change runs: it finishes only if it does not need that lock.
async function whileChannelLocked<T>(
    channelId: number,
    run: () => Promise<T>,
): Promise<T | 'blocked'> {
    const holder = f.dataSource.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
        scopedLockKey(f.schema, channelLockKey(channelId)),
    ]);
    const pending = run();
    const outcome = await Promise.race([
        pending,
        new Promise<'blocked'>(resolve => setTimeout(() => resolve('blocked'), 3000)),
    ]);
    await holder.rollbackTransaction();
    await holder.release();
    if (outcome === 'blocked') await pending;
    return outcome;
}

describe('channel locks', () => {
    it('a merge or split of a source without members takes no channel lock', async () => {
        const created = Number((await f.partners.partner('created')).id);
        await f.partners.members.add(f.ctx, b2bA, [target]);
        const channel = Number((await f.channel('b2b')).id);
        expect(await whileChannelLocked(channel, merge)).toBeUndefined();
        expect(
            await whileChannelLocked(channel, () =>
                f.partners.structure(f.ctx, [source], tx =>
                    f.partners.sync.split(tx, source, created),
                ),
            ),
        ).toBeUndefined();
    });

    it('locks only the channels the source is in', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await aged();
        const other = Number((await f.channel('b2c')).id);
        expect(await whileChannelLocked(other, merge)).toBeUndefined();
        expect((await live(target)).map(r => r.territoryId)).toEqual([b2bA]);
    });

    it('waits for the channel the source is in', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await aged();
        const channel = Number((await f.channel('b2b')).id);
        expect(await whileChannelLocked(channel, merge)).toBe('blocked');
    });
});

describe('a member added while the structure changes', () => {
    it('is refused as retired when the merge came first', async () => {
        await f.partners.merge(f.ctx, source, target);
        await expect(f.partners.members.add(f.ctx, b2bA, [source])).rejects.toThrow(
            /Inactive or retired/,
        );
        expect(await live(source)).toEqual([]);
    });

    it('is moved by the merge when the add came first', async () => {
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await f.partners.merge(f.ctx, source, target);
        expect(await live(source)).toEqual([]);
        expect((await live(target)).map(r => r.territoryId)).toEqual([b2bA]);
    });

    it('never stays on the source of a merge of an empty source racing an add', async () => {
        const outcomes = new Set<string>();
        for (let round = 0; round < 8; round += 1) {
            await f.reset();
            b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
            source = Number((await f.partners.partner('source')).id);
            target = Number((await f.partners.partner('target')).id);
            const [, added] = await Promise.allSettled([
                f.partners.merge(f.ctx, source, target),
                f.partners.members.add(f.ctx, b2bA, [source]),
            ]);
            expect(await live(source)).toEqual([]);
            if (added.status === 'fulfilled') {
                expect((await live(target)).map(r => r.territoryId)).toEqual([b2bA]);
                outcomes.add('moved');
            } else {
                expect(String(added.reason)).toMatch(/Inactive or retired/);
                expect(await live(target)).toEqual([]);
                outcomes.add('refused');
            }
        }
        expect(outcomes.size).toBeGreaterThan(0);
    }, 120_000);

    it('is copied by a split that came after it and stays out of one that came first', async () => {
        const created = Number((await f.partners.partner('created')).id);
        const other = Number((await f.partners.partner('other')).id);
        const split = (id: number): Promise<void> =>
            f.partners.structure(f.ctx, [source], tx => f.partners.sync.split(tx, source, id));
        await split(other);
        await f.partners.members.add(f.ctx, b2bA, [source]);
        expect(await live(other)).toEqual([]);
        await split(created);
        expect((await live(created)).map(r => r.territoryId)).toEqual([b2bA]);
    });

    it('is either copied by a racing split of an empty source or comes after it, never half', async () => {
        for (let round = 0; round < 8; round += 1) {
            await f.reset();
            b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
            source = Number((await f.partners.partner('source')).id);
            const created = Number((await f.partners.partner('created')).id);
            await Promise.all([
                f.partners.structure(f.ctx, [source], tx =>
                    f.partners.sync.split(tx, source, created),
                ),
                f.partners.members.add(f.ctx, b2bA, [source]),
            ]);
            const onSource = (await live(source)).map(r => r.territoryId);
            const onCreated = (await live(created)).map(r => r.territoryId);
            expect(onSource).toEqual([b2bA]);
            expect(onCreated.length === 0 || onCreated[0] === b2bA).toBe(true);
        }
    }, 120_000);
});

describe('split', () => {
    it('gives the new partner the current members of the source from today', async () => {
        const created = Number((await f.partners.partner('created')).id);
        await f.partners.members.add(f.ctx, b2bA, [source]);
        await aged();
        await f.partners.structure(f.ctx, [source], tx =>
            f.partners.sync.split(tx, source, created),
        );
        expect((await live(created)).map(r => [r.territoryId, r.validFrom])).toEqual([
            [b2bA, todayIso()],
        ]);
        expect((await live(source)).length).toBe(1);
    });
});
