import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PartnerTerritoryBackfillLog } from '../../entities/partner-territory-backfill-log.entity';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { seedStored } from './stored-members';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the derivation, the link dates and the unique indexes are decided in SQL.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;

const cp = async (territoryId?: number): Promise<number> => {
    const id = Number((await f.counterparty(true)).id);
    if (territoryId) await seedStored(f, territoryId, [id], '2026-01-01');
    return id;
};
const rows = (): Promise<PartnerTerritoryMember[]> =>
    f.dataSource.getRepository(PartnerTerritoryMember).find({ order: { id: 'ASC' } });
const sourceCount = (): Promise<number> => f.dataSource.getRepository(TerritoryMember).count();

beforeAll(async () => {
    f = await createFixture('territories_partner_backfill', { mirror: false });
});

beforeEach(async () => {
    await f.reset();
    f.partners.scope.all = true;
    b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
    b2bB = Number((await f.territory('b', 'dept-1', 'b2b')).id);
    b2c = Number((await f.territory('c', 'dept-1', 'b2c')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner territory backfill', () => {
    it('a dry run reports and writes nothing; the real run writes once and a rerun is idempotent', async () => {
        const partner = Number((await f.partners.partner('p1')).id);
        await f.partners.link(partner, await cp(b2bA));
        await f.partners.link(partner, await cp(b2bA));
        const before = await sourceCount();

        const dry = await f.partners.backfill.run(f.ctx, true);
        expect(dry).toMatchObject({
            dryRun: true,
            scanned: 1,
            partnersToWrite: 1,
            membersToWrite: 1,
        });
        expect(await rows()).toHaveLength(0);

        const real = await f.partners.backfill.run(f.ctx, false);
        expect(real).toMatchObject({
            partnersToWrite: 1,
            membersToWrite: 1,
            resolvedConflictPartners: 0,
        });
        const [member] = await rows();
        expect(member).toMatchObject({
            partnerId: partner,
            territoryId: b2bA,
            kind: 'primary',
            validTo: null,
        });
        expect(member.uuid).toMatch(/^[0-9a-f-]{36}$/);

        const again = await f.partners.backfill.run(f.ctx, false);
        expect(again).toMatchObject({ membersToWrite: 0, alreadyPresent: 1 });
        expect(await rows()).toHaveLength(1);
        expect(await sourceCount()).toBe(before);
    });

    it('resolves a partner spread over territories of one channel by its first counterparty', async () => {
        const split = Number((await f.partners.partner('split')).id);
        await f.partners.link(split, await cp(b2bA));
        await f.partners.link(split, await cp(b2bB));
        await f.partners.link(split, await cp(b2c));
        const fine = Number((await f.partners.partner('fine')).id);
        await f.partners.link(fine, await cp(b2bB));
        const oldRows = async (): Promise<unknown> =>
            f.dataSource.query('SELECT * FROM "territory_member" ORDER BY id');
        const before = await oldRows();
        const channelId = Number((await f.channel('b2b')).id);
        const expected = {
            resolvedConflictPartners: 1,
            resolvedConflicts: [
                { partnerId: split, channelId, chosenTerritoryId: b2bA, movedCounterpartyCount: 1 },
            ],
            partnersToWrite: 2,
            membersToWrite: 3,
        };

        const dry = await f.partners.backfill.run(f.ctx, true);
        expect(dry).toMatchObject(expected);
        expect(await rows()).toHaveLength(0);
        const real = await f.partners.backfill.run(f.ctx, false);
        expect(real).toMatchObject(expected);
        expect((await rows()).map(m => `${m.partnerId}:${m.territoryId}`).sort()).toEqual(
            [`${split}:${b2bA}`, `${split}:${b2c}`, `${fine}:${b2bB}`].sort(),
        );

        const again = await f.partners.backfill.run(f.ctx, false);
        expect(again).toMatchObject({
            membersToWrite: 0,
            alreadyPresent: 3,
            resolvedConflictPartners: 1,
        });
        expect(await rows()).toHaveLength(3);
        expect(await oldRows()).toEqual(before);

        const differ = await f.partners.read.conflicts(f.ctx, undefined, undefined);
        expect(differ.totalItems).toBe(1);
        expect(differ.items[0]).toMatchObject({
            partnerId: String(split),
            channelName: 'b2b',
            counterpartyCount: 1,
            memberTerritory: { id: String(b2bA), name: 'a' },
            territories: [{ id: String(b2bB), name: 'b', counterpartyCount: 1 }],
        });
    });

    it('prefers the earliest link over the lowest counterparty id', async () => {
        const partner = Number((await f.partners.partner('late first')).id);
        await f.partners.link(partner, await cp(b2bA), '2022-01-01');
        await f.partners.link(partner, await cp(b2bB), '2021-01-01');
        await f.partners.backfill.run(f.ctx, false);
        expect((await rows()).map(m => m.territoryId)).toEqual([b2bB]);
    });

    it('takes a partner across channels as one member per channel, and product territories as plain members', async () => {
        const partner = Number((await f.partners.partner('wide')).id);
        const p1 = Number((await f.territory('p1', 'dept-1', 'b2b', '1', 'product')).id);
        const p2 = Number((await f.territory('p2', 'dept-1', 'b2b', '1', 'product')).id);
        const one = await cp(b2bA);
        const two = await cp(b2c);
        await seedStored(f, p1, [one], '2026-01-01');
        await seedStored(f, p2, [two], '2026-01-01');
        await f.partners.link(partner, one);
        await f.partners.link(partner, two);

        const result = await f.partners.backfill.run(f.ctx, false);
        expect(result).toMatchObject({ resolvedConflictPartners: 0, membersToWrite: 4 });
        expect((await rows()).map(m => `${m.territoryId}:${m.kind}`).sort()).toEqual(
            [`${b2bA}:primary`, `${b2c}:primary`, `${p1}:product`, `${p2}:product`].sort(),
        );
    });

    it('skips and counts partners without a link valid today, retired and inactive ones', async () => {
        const member = await cp(b2bA);
        const closed = Number((await f.partners.partner('closed')).id);
        await f.partners.link(closed, member, '2020-01-01', '2021-01-01');
        const future = Number((await f.partners.partner('future')).id);
        await f.partners.link(future, await cp(b2bA), '2999-01-01');
        const bare = await f.partners.partner('bare');
        const off = Number((await f.partners.partner('off')).id);
        await f.partners.link(off, await cp(b2bB));
        await f.dataSource.query(`UPDATE "partner" SET status = 'inactive' WHERE id = $1`, [off]);

        const result = await f.partners.backfill.run(f.ctx, false);
        expect(result).toMatchObject({ scanned: 0, membersToWrite: 0, withoutOpenLink: 3 });
        expect(await rows()).toHaveLength(0);
        expect(bare.id).toBeDefined();
    });

    it('works in bounded batches and continues on the next call', async () => {
        for (let i = 0; i < 3; i += 1) {
            const partner = Number((await f.partners.partner(`p${i}`)).id);
            await f.partners.link(partner, await cp(b2bA));
        }
        const first = await f.partners.backfill.run(f.ctx, false, 1, 2);
        expect(first).toMatchObject({ batches: 2, hasMore: true, membersToWrite: 2 });
        const second = await f.partners.backfill.run(f.ctx, false, 1, 5);
        expect(second).toMatchObject({ hasMore: false, alreadyPresent: 2, membersToWrite: 1 });
        expect(await rows()).toHaveLength(3);
    });

    it('records a log row per written batch and none for a dry run', async () => {
        const partner = Number((await f.partners.partner('logged')).id);
        await f.partners.link(partner, await cp(b2bA));
        await f.partners.backfill.run(f.ctx, true);
        const logs = f.dataSource.getRepository(PartnerTerritoryBackfillLog);
        expect(await logs.count()).toBe(0);
        await f.partners.backfill.run(f.ctx, false);
        const [log] = await logs.find();
        expect(log).toMatchObject({
            partnerIds: [partner],
            memberCount: 1,
            actorAdministratorId: '1',
        });
        await f.partners.backfill.run(f.ctx, false);
        expect(await logs.count()).toBe(1);
    });

    it('refuses a caller without the whole-company territory or partner scope', async () => {
        f.state.scope = { kind: 'own', administratorId: '3' };
        await expect(f.partners.backfill.run(f.ctx, true)).rejects.toBeInstanceOf(ForbiddenError);
        f.state.scope = { kind: 'all', administratorId: '1' };
        f.partners.scope.all = false;
        await expect(f.partners.backfill.run(f.ctx, true)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('uses a statement count that does not grow with the number of partners in a batch', async () => {
        const seed = async (n: number, territory: number): Promise<void> => {
            for (let i = 0; i < n; i += 1) {
                const partner = Number((await f.partners.partner(`bulk ${n} ${i}`)).id);
                await f.partners.link(partner, await cp(territory));
            }
        };
        const statements = async (): Promise<number> => {
            let count = 0;
            const original = f.dataSource.logger;
            Object.assign(f.dataSource, { logger: { ...original, logQuery: () => (count += 1) } });
            try {
                await f.partners.backfill.run(f.ctx, false);
            } finally {
                Object.assign(f.dataSource, { logger: original });
            }
            return count;
        };
        await seed(3, b2bA);
        const small = await statements();
        await seed(30, b2bB);
        const large = await statements();
        expect(large).toBeLessThanOrEqual(small + 2);
        expect(await rows()).toHaveLength(33);
    });

    it('cuts a batch by the rows of its partners, keeping a partner larger than the budget alone', async () => {
        const grow = async (name: string, size: number): Promise<number> => {
            const partner = Number((await f.partners.partner(name)).id);
            for (let i = 0; i < size; i += 1) await f.partners.link(partner, await cp(b2bA));
            return partner;
        };
        await grow('big', 4);
        await grow('small one', 1);
        await grow('small two', 1);
        const dry = await f.partners.backfill.run(f.ctx, true, 200, 50, 10_000, 3);
        expect(dry).toMatchObject({ batches: 2, scanned: 3, hasMore: false });
        const real = await f.partners.backfill.run(f.ctx, false, 200, 50, 10_000, 3);
        expect(real).toMatchObject({ batches: 2, membersToWrite: 3, hasMore: false });
        expect(await rows()).toHaveLength(3);
    });
});
