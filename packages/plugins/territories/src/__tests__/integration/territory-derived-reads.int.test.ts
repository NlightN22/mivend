import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestConnection,
    dropTestSchema,
    queryCountingLogger,
    type QueryCounter,
} from 'shared';

import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryUnassignedFeedService } from '../../territory-unassigned-feed.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres, no stored counterparty member anywhere: the readers derive from partner members and dated links.
let f: Fixture;
let territory: number;
let channelId: number;

const member = (
    partnerId: number,
    from: string,
    to: string | null = null,
    tid = territory,
): Promise<PartnerTerritoryMember> =>
    f.dataSource.getRepository(PartnerTerritoryMember).save(
        new PartnerTerritoryMember({
            partnerId,
            territoryId: tid,
            channelId,
            kind: 'primary',
            validFrom: from,
            validTo: to,
        }),
    );
const partner = async (name: string): Promise<number> =>
    Number((await f.partners.partner(name)).id);
const counterparty = async (): Promise<number> => Number((await f.counterparty(true, 'dept-1')).id);
const storedRows = async (): Promise<number> =>
    Number((await f.dataSource.query('SELECT count(*) AS n FROM territory_member'))[0].n);

beforeAll(async () => {
    f = await createFixture('territories_derived_reads', { mirror: false });
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'North')`,
    );
    const created = await f.territory('a', 'dept-1', 'b2b');
    territory = Number(created.id);
    channelId = Number(created.channelId);
    await f.watch('grp-1', 'b2b');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('readers derive the counterparty view from partner members', () => {
    it('lists the counterparties of the partner, counts them and cuts the period by the link', async () => {
        const [c1, c2, c3] = [await counterparty(), await counterparty(), await counterparty()];
        const p1 = await partner('p1');
        const p2 = await partner('p2');
        await f.partners.link(p1, c1, '2020-01-01');
        await f.partners.link(p1, c2, '2026-03-01');
        await f.partners.link(p2, c3, '2020-01-01');
        await member(p1, '2026-01-01');

        const page = await f.read.members(f.ctx, territory, {});
        expect(await storedRows()).toBe(0);
        expect(page.totalItems).toBe(2);
        expect(page.items.map(i => [i.counterpartyId, i.validFrom]).sort()).toEqual(
            [
                [String(c1), '2026-01-01'],
                [String(c2), '2026-03-01'],
            ].sort(),
        );
        expect(new Set(page.items.map(i => i.id)).size).toBe(2);
        const onDay = await f.read.members(f.ctx, territory, { asOf: '2026-02-01' });
        expect(onDay.items.map(i => i.counterpartyId)).toEqual([String(c1)]);
        expect((await f.read.get(f.ctx, territory))?.currentMemberCount).toBe(2);
    });

    it('a closed partner member leaves the list unless history is asked for', async () => {
        const c1 = await counterparty();
        const p1 = await partner('p1');
        await f.partners.link(p1, c1);
        await member(p1, '2026-01-01', '2026-02-01');
        expect((await f.read.members(f.ctx, territory, {})).totalItems).toBe(0);
        expect((await f.read.members(f.ctx, territory, { includeClosed: true })).totalItems).toBe(
            1,
        );
    });

    it('counts partners, not counterparties: a counterparty without a partner is outside the control', async () => {
        const [covered, gap] = [await counterparty(), await counterparty()];
        await counterparty();
        const p1 = await partner('p1');
        const p2 = await partner('p2');
        await f.partners.link(p1, covered);
        await f.partners.link(p2, gap);
        await member(p1, '2026-01-01');

        const [card] = await f.coverage.cards(f.ctx);
        expect(card).toMatchObject({ total: 2, withTerritory: 1, withoutTerritory: 1 });
        const list = await f.coverage.withoutTerritory(f.ctx, channelId, {});
        expect(list.items.map(i => i.id)).toEqual([String(p2)]);
        expect(list.items[0]).toMatchObject({ name: 'p2', counterpartiesCount: 1 });
        expect(await storedRows()).toBe(0);
    });

    it('a closed partner member returns the partner to the list with the days since the end; a partner whose link ended is not controlled', async () => {
        const [c1, c2] = [await counterparty(), await counterparty()];
        const p1 = await partner('p1');
        const p2 = await partner('p2');
        await f.dataSource.query(`UPDATE "partner" SET "createdAt" = '2020-01-01'`);
        await f.partners.link(p1, c1, '2020-01-01', '2026-02-01');
        await f.partners.link(p2, c2, '2020-01-01');
        await member(p1, '2026-01-01');
        await member(p2, '2026-01-01', '2026-02-01');
        const list = await f.coverage.withoutTerritory(f.ctx, channelId, {});
        expect(list.items.map(i => i.id)).toEqual([String(p2)]);
        expect(list.items[0].daysWithout).toBeGreaterThan(30);
    });

    it('the unassigned feed lists the same partners as the coverage list', async () => {
        const [covered, gap] = [await counterparty(), await counterparty()];
        const p1 = await partner('p1');
        await f.partners.link(p1, covered);
        await member(p1, '2026-01-01');
        const p2 = await partner('p2');
        await f.partners.link(p2, gap);
        const feed = new TerritoryUnassignedFeedService(createTestConnection(f.dataSource));
        const recipients = await feed.recipientsWithUnassigned(f.ctx);
        const items = (
            await Promise.all(recipients.map(r => feed.listForRecipient(f.ctx, r)))
        ).flat();
        const row = (
            await f.dataSource.query('SELECT "uuid", "number" FROM partner WHERE id = $1', [p2])
        )[0];
        expect(items).toMatchObject([
            {
                partnerUuid: row.uuid,
                partnerNumber: row.number,
                partnerName: 'p2',
                counterpartiesCount: 1,
            },
        ]);
    });

    it('freezes the composition of a territory with the uuids of its partners, whatever their links', async () => {
        const [c1, c2] = [await counterparty(), await counterparty()];
        const p1 = await partner('p1');
        const p2 = await partner('p2');
        await f.partners.link(p1, c1);
        await f.partners.link(p2, c2, '2026-05-01');
        await member(p1, '2026-01-01');
        await member(p2, '2026-05-01');
        const uuid = async (id: number): Promise<string> =>
            (await f.dataSource.query('SELECT "uuid" FROM partner WHERE id = $1', [id]))[0].uuid;
        const mid = await f.composition.on(f.ctx, territory, '2026-02-01');
        expect(mid.memberPartnerUuids).toEqual([await uuid(p1)]);
        const late = await f.composition.on(f.ctx, territory, '2026-06-01');
        expect(late.memberPartnerUuids).toEqual([await uuid(p1), await uuid(p2)].sort());
        const kept = await f.composition.on(f.ctx, territory, '2026-06-01', '2026-02-01');
        expect(kept.memberPartnerUuids).toEqual(late.memberPartnerUuids);
    });

    it('the product coverage counts counterparties with a primary territory through the partner', async () => {
        const c1 = await counterparty();
        await counterparty();
        const p1 = await partner('p1');
        await f.partners.link(p1, c1);
        await member(p1, '2026-01-01');
        const summary = await f.productCoverage.summary(f.ctx);
        expect(summary.controlledCounterparties).toBe(2);
    });

    it('reads the members of a territory in a constant number of statements', async () => {
        const counter: QueryCounter = { count: 0 };
        const statements = async (): Promise<number> => {
            const holder = f.dataSource as unknown as { logger: unknown };
            const original = holder.logger;
            holder.logger = queryCountingLogger(counter);
            counter.count = 0;
            await f.read.members(f.ctx, territory, {});
            await f.coverage.withoutTerritory(f.ctx, channelId, {});
            holder.logger = original;
            return counter.count;
        };
        const p1 = await partner('p1');
        await member(p1, '2026-01-01');
        for (let i = 0; i < 3; i++) await f.partners.link(p1, await counterparty());
        const small = await statements();
        for (let i = 0; i < 20; i++) await f.partners.link(p1, await counterparty());
        expect(await statements()).toBe(small);
    });
});
