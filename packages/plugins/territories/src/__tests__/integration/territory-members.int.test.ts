import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema, mirrorPartnerOf } from 'shared';

import { todayIso } from '../../date-rules';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the unique indexes, the channel lock, the close rule and the counterparty scope are decided in SQL.
let f: Fixture;
let b2bA: number;
let b2bB: number;
let b2c: number;

const rowsOf = async (counterpartyId: number, channel: string): Promise<PartnerTerritoryMember[]> =>
    f.dataSource.getRepository(PartnerTerritoryMember).findBy({
        partnerId: await mirrorPartnerOf(f.dataSource, counterpartyId),
        channelId: Number((await f.channel(channel)).id),
    });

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
    it('adds a partner once across all channels', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await f.members.add(f.ctx, b2bA, [cp], '2026-01-01');
        for (const territory of [b2bB, b2c]) {
            await expect(f.members.add(f.ctx, territory, [cp], '2026-01-01')).rejects.toThrow(
                /already have a primary territory/,
            );
        }
        expect(await rowsOf(cp, 'b2b')).toHaveLength(1);
    });

    it('refuses an inactive partner on add', async () => {
        const cp = Number((await f.counterparty(true)).id);
        await mirrorPartnerOf(f.dataSource, cp);
        await f.dataSource.query(`UPDATE partner SET status = 'inactive'`);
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

    it('refuses to close a partner with an active counterparty and one that is not a current member', async () => {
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
        await mirrorPartnerOf(f.dataSource, cp);
        const results = await Promise.allSettled([
            f.members.add(f.ctx, b2bA, [cp], '2026-01-01'),
            f.members.add(f.ctx, b2bB, [cp], '2026-01-01'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failure = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(String(failure.reason)).toMatch(/already have a primary territory/);
        expect(await rowsOf(cp, 'b2b')).toHaveLength(1);
    });

    it('refuses a partner outside the partner scope and writes nothing for it', async () => {
        const mine = await f.partners.partner('mine', '2');
        const foreign = await f.partners.partner('foreign', '9');
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['2'];
        await expect(f.partners.members.add(f.ctx, b2bA, [Number(foreign.id)])).rejects.toThrow(
            ForbiddenError,
        );
        await expect(
            f.partners.members.add(f.ctx, b2bA, [Number(mine.id), Number(foreign.id)]),
        ).rejects.toThrow(ForbiddenError);
        expect(await f.dataSource.getRepository(PartnerTerritoryMember).count()).toBe(0);
        await f.partners.members.add(f.ctx, b2bA, [Number(mine.id)]);
        await expect(f.partners.members.close(f.ctx, b2bA, [Number(foreign.id)])).rejects.toThrow(
            ForbiddenError,
        );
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
        const repo = f.dataSource.getRepository(PartnerTerritoryMember);
        const channelId = Number((await f.channel('b2b')).id);
        const partnerId = await mirrorPartnerOf(f.dataSource, cp);
        const row = (territoryId: number): PartnerTerritoryMember =>
            new PartnerTerritoryMember({
                territoryId,
                partnerId,
                channelId,
                kind: 'primary',
                validFrom: '2026-01-01',
                validTo: null,
            });
        await repo.save(row(b2bA));
        await expect(repo.save(row(b2bB))).rejects.toThrow(
            /IDX_partner_territory_member_open(_partner)?"/,
        );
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
                `SELECT "validFrom"::text AS "from", "validTo"::text AS "to" FROM partner_territory_member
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
