import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { seedStored } from './stored-members';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the channel lock, the partial unique index and the scope joins are decided in SQL.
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
    it('adds once per channel for a primary territory and allows another channel', async () => {
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await expect(f.partners.members.add(f.ctx, b2bB, [partner])).rejects.toThrow(
            /already in a territory/,
        );
        await f.partners.members.add(f.ctx, b2c, [partner]);
        expect(await open()).toBe(2);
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

    it('two writers racing for one partner in one channel: exactly one wins, one open row remains', async () => {
        const results = await Promise.allSettled([
            f.partners.members.add(f.ctx, b2bA, [partner]),
            f.partners.members.add(f.ctx, b2bB, [partner]),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
        expect(await open()).toBe(1);
    });

    it('a backfill racing a writer neither duplicates nor fails', async () => {
        const counterparty = Number((await f.counterparty(true)).id);
        await seedStored(f, b2bA, [counterparty], '2026-01-01');
        await f.partners.link(partner, counterparty);
        const results = await Promise.allSettled([
            f.partners.backfill.run(f.ctx, false),
            f.partners.backfill.run(f.ctx, false),
            f.partners.members.add(f.ctx, b2bA, [partner]),
        ]);
        expect(results.filter(r => r.status === 'rejected').length).toBeLessThanOrEqual(1);
        const settled = results.slice(0, 2).every(r => r.status === 'fulfilled');
        expect(settled).toBe(true);
        expect(await open()).toBe(1);
    });

    it('reads a territory and a partner only inside the caller territory scope, and masks a foreign partner', async () => {
        await f.partners.members.add(f.ctx, b2bA, [partner]);
        await f.partners.members.add(f.ctx, b2c, [partner]);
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
        await expect(f.partners.read.conflicts(f.ctx, undefined, undefined)).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        f.state.scope = { kind: 'all', administratorId: '1' };
        await expect(f.partners.read.conflicts(f.ctx, undefined, undefined)).rejects.toBeInstanceOf(
            ForbiddenError,
        );
        f.partners.scope.all = true;
        expect((await f.partners.read.conflicts(f.ctx, undefined, undefined)).totalItems).toBe(0);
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
