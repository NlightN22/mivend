import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { derivedMembershipSql, dropTestSchema } from 'shared';

import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the partner and channel locks, the partial unique index and the scope joins are decided in SQL.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;
let partner: number;

const open = (): Promise<number> =>
    f.dataSource.getRepository(PartnerTerritoryMember).countBy({ partnerId: partner });

beforeAll(async () => {
    f = await createFixture('territories_partner_members', { mirror: false });
});

beforeEach(async () => {
    await f.reset();
    f.partners.scope.all = true;
    f.partners.scope.administratorIds = [];
    b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
    b2bB = Number((await f.territory('b', 'dept-1', 'b2b')).id);
    b2c = Number((await f.territory('c', 'dept-1', 'b2c')).id);
    partner = Number((await f.partners.partner('partner one', '7')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner territory members', () => {
    it('refuses a second primary territory of a partner in the same or another channel, naming the holder', async () => {
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        for (const territory of [b2bA, b2bB, b2c]) {
            await expect(f.partners.members.add(f.ctx, territory, [partner])).rejects.toMatchObject(
                {
                    message: expect.stringContaining('"a"'),
                    extensions: { code: 'PARTNER_ALREADY_HAS_PRIMARY_TERRITORY' },
                },
            );
        }
        expect(await open()).toBe(1);
    });

    it('a partner with a closed primary membership joins a territory of another channel', async () => {
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await f.partners.members.close(f.ctx, b2bA, [partner]);
        await f.partners.members.add(f.ctx, b2c, [partner]);
        expect(await open()).toBe(1);
    });

    it('the members a territory fact is read from never include a partner held by another territory', async () => {
        const counterparty = Number((await f.counterparty(true)).id);
        await f.partners.link(partner, counterparty);
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await expect(f.partners.members.add(f.ctx, b2c, [partner])).rejects.toThrow();
        const rows: Array<{ territoryId: number }> = await f.dataSource.query(
            `SELECT "territoryId" FROM (${derivedMembershipSql()}) m WHERE m."counterpartyId" = $1`,
            [counterparty],
        );
        expect(rows.map(r => Number(r.territoryId))).toEqual([b2bA]);
    });

    it('refuses an unknown, inactive or retired partner', async () => {
        await expect(f.partners.members.add(f.ctx, b2bA, [999999])).rejects.toThrow();
        await f.dataSource.query(`UPDATE "partner" SET status = 'inactive' WHERE id = $1`, [
            partner,
        ]);
        await expect(f.partners.members.add(f.ctx, b2bA, [partner])).rejects.toThrow(
            /Inactive or retired/,
        );
    });

    it('closing ends a running member and withdraws one that starts today, then the partner can move', async () => {
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await f.partners.members.close(f.ctx, b2bA, [partner]);
        expect(await open()).toBe(0);
        await f.partners.members.add(f.ctx, b2bB, [partner]);
        await f.dataSource.query(
            `UPDATE "partner_territory_member" SET "validFrom" = '2020-01-01'`,
        );
        const [ended] = await f.partners.members.close(f.ctx, b2bB, [partner]);
        expect(ended.validTo).not.toBeNull();
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await expect(f.partners.members.close(f.ctx, b2c, [partner])).rejects.toThrow(
            /Not current members/,
        );
    });

    it.each([
        ['one channel', () => [b2bA, b2bB]],
        ['two channels', () => [b2bA, b2c]],
    ])(
        'two writers racing for one partner in %s: exactly one wins, one open row remains',
        async (_name, pick) => {
            const [first, second] = pick();
            const results = await Promise.allSettled([
                f.partners.members.add(f.ctx, first, [partner]),
                f.partners.members.add(f.ctx, second, [partner]),
            ]);
            expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
            expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
            expect(await open()).toBe(1);
        },
    );

    it('reads a territory and a partner only inside the caller territory scope, and masks a foreign partner', async () => {
        const other = Number((await f.partners.partner('partner two', '7')).id);
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await f.partners.members.add(f.ctx, b2c, [other]);
        await f.dataSource.getRepository(TerritoryAssignee).save(
            new TerritoryAssignee({
                territoryId: b2bA,
                administratorId: '3',
                validFrom: '2020-01-01',
                validTo: null,
            }),
        );
        f.state.scope = { kind: 'own', administratorId: '3' };
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['3'];

        expect(await f.partners.read.byTerritory(f.ctx, b2c, undefined)).toEqual({
            items: [],
            totalItems: 0,
        });
        const mine = await f.partners.read.byPartner(f.ctx, partner, undefined);
        expect(mine.items.map(i => i.territoryId)).toEqual([String(b2bA)]);
        expect(mine.items[0]).toMatchObject({
            partnerNumber: null,
            partnerName: null,
            kind: 'primary',
        });

        f.partners.scope.administratorIds = ['7'];
        const visible = await f.partners.read.byTerritory(f.ctx, b2bA, undefined);
        expect(visible.items[0]).toMatchObject({ partnerName: 'partner one', territoryName: 'a' });
    });

    it('filters by day and hides closed members unless asked', async () => {
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await f.dataSource.query(
            `UPDATE "partner_territory_member" SET "validFrom" = '2020-01-01', "validTo" = '2021-01-01'`,
        );
        expect((await f.partners.read.byTerritory(f.ctx, b2bA, undefined)).totalItems).toBe(0);
        expect(
            (await f.partners.read.byTerritory(f.ctx, b2bA, { includeClosed: true })).totalItems,
        ).toBe(1);
        expect(
            (await f.partners.read.byTerritory(f.ctx, b2bA, { asOf: '2020-06-01' })).totalItems,
        ).toBe(1);
        expect(
            (await f.partners.read.byTerritory(f.ctx, b2bA, { asOf: '2021-01-01' })).totalItems,
        ).toBe(0);
    });
});
