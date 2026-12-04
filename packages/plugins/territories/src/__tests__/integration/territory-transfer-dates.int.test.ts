import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { todayIso } from '../../date-rules';
import { firstDayOfNextMonth } from '../../effective-date.rules';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the day a move starts and what the scheduled records mean meanwhile.
const DAY = '2099-01-01';
let f: Fixture;
let from: number;
let toSameHead: number;
let toOtherHead: number;

const membersOf = (counterpartyId: number): Promise<TerritoryMember[]> =>
    f.dataSource
        .getRepository(TerritoryMember)
        .find({ where: { counterpartyId }, order: { id: 'ASC' } });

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
        effectiveDate: DAY,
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

describe('the date', () => {
    const effectiveDateOf = async (id: number): Promise<string> =>
        (await f.dataSource.getRepository(TerritoryTransferRequest).findOneByOrFail({ id }))
            .effectiveDate;

    it('rolls an old date forward at submit and at a late approval, never to today', async () => {
        const next = firstDayOfNextMonth(todayIso());
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.dataSource.query(
            `UPDATE territory_transfer_request SET "effectiveDate" = '2020-01-01'`,
        );
        await f.transfers.submit(f.ctx, id);
        expect(await effectiveDateOf(id)).toBe(next);
        f.state.planEnd = '2098-06-30';
        await approve(id);
        expect(await effectiveDateOf(id)).toBe('2098-07-01');
        expect((await membersOf(cp))[0].validTo).toBe('2098-07-01');
    });

    it('keeps the running membership until the day, lists both records and refuses a second move', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        await approve(id);
        for (const territory of [from, toOtherHead]) {
            expect((await f.read.members(f.ctx, territory, {})).totalItems).toBe(1);
        }
        expect((await f.read.get(f.ctx, from))?.currentMemberCount).toBe(1);
        expect((await f.read.get(f.ctx, toOtherHead))?.currentMemberCount).toBe(0);
        await expect(draft(toSameHead, [cp])).rejects.toThrow(/not a current member/);
        await expect(f.lifecycle.close(f.ctx, from)).rejects.toThrow(/customers/);
    });

    it('closing a customer that has a scheduled move ends it today and withdraws the move', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        await approve(id);
        await f.dataSource.query(`UPDATE "counterparty" SET "isActive" = false`);
        await f.members.close(f.ctx, from, [cp]);
        expect(await membersOf(cp)).toMatchObject([{ territoryId: from, validTo: todayIso() }]);
    });
});
