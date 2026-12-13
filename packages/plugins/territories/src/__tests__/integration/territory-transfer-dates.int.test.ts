import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, mirrorPartnerOf } from 'shared';

import { todayIso } from '../../date-rules';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: a move takes the day of its approval; same-day corrections and records stored for a later day.
const DAY = '2099-01-01';
let f: Fixture;
let from: number;
let toSameHead: number;
let toOtherHead: number;

const membersOf = async (counterpartyId: number): Promise<PartnerTerritoryMember[]> =>
    f.dataSource.getRepository(PartnerTerritoryMember).find({
        where: { partnerId: await mirrorPartnerOf(f.dataSource, counterpartyId) },
        order: { id: 'ASC' },
    });

async function member(territoryId: number, active = true): Promise<number> {
    const cp = Number((await f.counterparty(active)).id);
    await f.members.add(f.ctx, territoryId, [cp], '2026-01-01');
    return cp;
}

async function draft(toId: number, counterpartyIds: number[]): Promise<number> {
    const row = await f.transfers.create(f.ctx, {
        fromTerritoryId: String(from),
        toTerritoryId: String(toId),
        counterpartyIds: counterpartyIds.map(String),
        reason: 'Rebalance',
    });
    return Number(row.id);
}

const approve = (transferId: number): ReturnType<typeof f.transferApply.applyDecision> =>
    f.transferApply.applyDecision(f.ctx, {
        transferId,
        version: 1,
        outcome: 'approved',
        comment: null,
    });

beforeAll(async () => {
    f = await createFixture('territories_transfer_dates');
});

beforeEach(async () => {
    await f.reset();
    from = Number((await f.territory('from', 'dept-1', 'b2b')).id);
    toSameHead = Number((await f.territory('same', 'dept-1', 'b2b', '1')).id);
    toOtherHead = Number((await f.territory('other', 'dept-1', 'b2b', '2')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const rowsOf = async (counterpartyId: number): Promise<Array<[number, string, string | null]>> =>
    (await membersOf(counterpartyId)).map(m => [m.territoryId, m.validFrom, m.validTo]);

async function moveNow(source: number, target: number, cp: number): Promise<void> {
    from = source;
    const id = await draft(target, [cp]);
    await f.transfers.submit(f.ctx, id);
    await approve(id);
}

describe('the date', () => {
    const effectiveDateOf = async (id: number): Promise<string> =>
        (await f.dataSource.getRepository(TerritoryTransferRequest).findOneByOrFail({ id }))
            .effectiveDate;

    it.each(['2020-01-01', '2999-01-01'])(
        'is the day of the approval for a request that stored %s',
        async stored => {
            const cp = await member(from);
            const id = await draft(toOtherHead, [cp]);
            await f.transfers.submit(f.ctx, id);
            await f.dataSource.query(`UPDATE territory_transfer_request SET "effectiveDate" = $1`, [
                stored,
            ]);
            await approve(id);
            expect(await effectiveDateOf(id)).toBe(todayIso());
            expect(await rowsOf(cp)).toEqual([
                [from, '2026-01-01', todayIso()],
                [toOtherHead, todayIso(), null],
            ]);
        },
    );

    it('corrects a membership that started the same day instead of leaving an empty one', async () => {
        const source = from;
        const cp = await member(source);
        await moveNow(source, toOtherHead, cp);
        await moveNow(toOtherHead, toSameHead, cp);
        expect(await rowsOf(cp)).toEqual([
            [source, '2026-01-01', todayIso()],
            [toSameHead, todayIso(), null],
        ]);
        await moveNow(toSameHead, source, cp);
        expect(await rowsOf(cp)).toEqual([
            [source, '2026-01-01', todayIso()],
            [source, todayIso(), null],
        ]);
    });
});

describe('a move stored for a later day', () => {
    async function scheduled(): Promise<number> {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        await approve(id);
        await f.dataSource.query(
            `UPDATE partner_territory_member SET "validTo" = $1 WHERE "territoryId" = $2`,
            [DAY, from],
        );
        await f.dataSource.query(
            `UPDATE partner_territory_member SET "validFrom" = $1 WHERE "territoryId" = $2`,
            [DAY, toOtherHead],
        );
        return cp;
    }

    it('stays valid: both records are listed and neither side moves again before it', async () => {
        const cp = await scheduled();
        for (const territory of [from, toOtherHead]) {
            expect((await f.read.members(f.ctx, territory, {})).totalItems).toBe(1);
        }
        expect((await f.read.get(f.ctx, from))?.currentMemberCount).toBe(1);
        expect((await f.read.get(f.ctx, toOtherHead))?.currentMemberCount).toBe(0);
        await expect(draft(toSameHead, [cp])).rejects.toThrow(/not a current member/);
        from = toOtherHead;
        await expect(draft(toSameHead, [cp])).rejects.toThrow(/only on 2099-01-01/);
    });

    it('closing a customer that has one ends it today and withdraws the move', async () => {
        const cp = await scheduled();
        await f.dataSource.query(`UPDATE "counterparty" SET "isActive" = false`);
        await f.members.close(f.ctx, from, [cp]);
        expect(await membersOf(cp)).toMatchObject([{ territoryId: from, validTo: todayIso() }]);
    });
});
