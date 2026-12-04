import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntityNotFoundError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { firstDayOfNextMonth } from '../../effective-date.rules';
import { todayIso } from '../../date-rules';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the channel lock, the open-member index and the status guard decide who wins when moves race.
const DAY = '2099-01-01';
let f: Fixture;
let from: number;
let toSameHead: number;
let toOtherHead: number;

const membersOf = (counterpartyId: number): Promise<TerritoryMember[]> =>
    f.dataSource
        .getRepository(TerritoryMember)
        .find({ where: { counterpartyId }, order: { id: 'ASC' } });
const openTerritory = async (counterpartyId: number): Promise<number | undefined> =>
    (await membersOf(counterpartyId)).find(m => m.validTo === null)?.territoryId;
const statusOf = async (id: number): Promise<string> =>
    (await f.dataSource.getRepository(TerritoryTransferRequest).findOneByOrFail({ id })).status;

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
    f = await createFixture('territories_transfer');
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

describe('preview and create', () => {
    it('names the receiving head and the day: the next month, or after the approved period', async () => {
        const next = firstDayOfNextMonth(todayIso());
        expect(await f.transfers.preview(f.ctx, from, toOtherHead)).toEqual({
            effectiveDate: next,
            receivingHeadAdministratorId: '2',
            receivingHeadName: 'Person 2',
        });
        f.state.planEnd = '2099-03-31';
        expect((await f.transfers.preview(f.ctx, from, toSameHead)).effectiveDate).toBe(
            '2099-04-01',
        );
    });

    it('keeps a numeric number and a snapshot, and refuses non-members, inactive ones and another channel', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        const row = await f.dataSource
            .getRepository(TerritoryTransferRequest)
            .findOneByOrFail({ id });
        expect(row.number).toMatch(/^\d+$/);
        expect(row.counterparties).toHaveLength(1);
        const stranger = Number((await f.counterparty(true)).id);
        await expect(draft(toOtherHead, [stranger])).rejects.toThrow(/not a current member/);
        const inactive = await member(from);
        await f.dataSource.query(
            `UPDATE "counterparty" SET "isActive" = false WHERE id = ${inactive}`,
        );
        await expect(draft(toOtherHead, [inactive])).rejects.toThrow(/inactive/);
        const other = Number((await f.territory('c', 'dept-1', 'b2c')).id);
        await expect(draft(other, [cp])).rejects.toThrow(/different sales channels/);
    });

    it('a debtor counterparty can be transferred', async () => {
        const cp = await member(from);
        await expect(draft(toOtherHead, [cp])).resolves.toBeGreaterThan(0);
    });
});

describe('one head on both sides', () => {
    it('still goes to the service; the automatic result moves at the boundary', async () => {
        const cp = await member(from);
        const id = await draft(toSameHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        expect(await statusOf(id)).toBe('submitted');
        expect(f.port.enqueued).toEqual([id]);
        expect(await openTerritory(cp)).toBe(from);
        await approve(id);
        const rows = await membersOf(cp);
        expect(rows[0]).toMatchObject({ territoryId: from, validTo: DAY });
        expect(rows[1]).toMatchObject({ territoryId: toSameHead, validFrom: DAY, validTo: null });
    });

    it('lets the head of the receiving territory submit', async () => {
        const cp = await member(from);
        f.state.scope = { kind: 'all', administratorId: '2' };
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        const row = await f.dataSource
            .getRepository(TerritoryTransferRequest)
            .findOneByOrFail({ id });
        expect(row).toMatchObject({ initiatorErpId: 'erp-2', receivingHeadErpId: 'erp-2' });
    });
});

describe('another head: approval', () => {
    it('submits to the service and leaves the members untouched until the result', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        expect(await statusOf(id)).toBe('submitted');
        expect(f.port.enqueued).toEqual([id]);
        expect(await openTerritory(cp)).toBe(from);
        const row = await f.dataSource
            .getRepository(TerritoryTransferRequest)
            .findOneByOrFail({ id });
        expect(row).toMatchObject({ initiatorErpId: 'erp-1', receivingHeadErpId: 'erp-2' });
    });

    it('refuses a missing ERP id', async () => {
        const cp = await member(from);
        f.state.erpIds.delete('2');
        const id = await draft(toOtherHead, [cp]);
        await expect(f.transfers.submit(f.ctx, id)).rejects.toThrow(/no ERP user id/);
        expect(f.port.enqueued).toEqual([]);
    });

    it('applies the move once on an approved result and ignores a repeat', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        const decision = {
            transferId: id,
            version: 1,
            outcome: 'approved',
            comment: null,
        } as const;
        expect(await f.transferApply.applyDecision(f.ctx, decision)).toEqual({ applied: true });
        expect(await f.transferApply.applyDecision(f.ctx, decision)).toMatchObject({
            applied: false,
        });
        expect(await openTerritory(cp)).toBe(toOtherHead);
        expect(await membersOf(cp)).toHaveLength(2);
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        'leaves the members untouched on %s',
        async outcome => {
            const cp = await member(from);
            const id = await draft(toOtherHead, [cp]);
            await f.transfers.submit(f.ctx, id);
            await f.transferApply.applyDecision(f.ctx, {
                transferId: id,
                version: 1,
                outcome,
                comment: 'No',
            });
            expect(await statusOf(id)).toBe(outcome);
            expect(await openTerritory(cp)).toBe(from);
        },
    );

    it('ignores a result for another version', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        const result = await f.transferApply.applyDecision(f.ctx, {
            transferId: id,
            version: 2,
            outcome: 'approved',
            comment: null,
        });
        expect(result.applied).toBe(false);
        expect(await openTerritory(cp)).toBe(from);
    });

    it('marks the request failed and moves nobody when a counterparty left the source meanwhile', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        await f.dataSource.query(`UPDATE territory_member SET "validTo" = '2099-02-01'`);
        await f.transferApply.applyDecision(f.ctx, {
            transferId: id,
            version: 1,
            outcome: 'approved',
            comment: null,
        });
        expect(await statusOf(id)).toBe('failed');
        expect(await membersOf(cp)).toHaveLength(1);
    });

    it('two scheduled moves of one counterparty racing: one is applied, the other fails', async () => {
        const cp = await member(from);
        const first = await draft(toOtherHead, [cp]);
        const second = await draft(toSameHead, [cp]);
        await f.transfers.submit(f.ctx, first);
        await f.transfers.submit(f.ctx, second);
        await Promise.all([approve(first), approve(second)]);
        const statuses = [await statusOf(first), await statusOf(second)].sort();
        expect(statuses).toEqual(['approved', 'failed']);
        expect(await membersOf(cp)).toHaveLength(2);
        expect((await membersOf(cp)).filter(m => m.validTo === null)).toHaveLength(1);
    });
});

describe('targets', () => {
    it('lists active territories of the channel from every department, by name and searchable', async () => {
        const far = await f.territory('Far', 'dept-9', 'b2b', '5');
        await f.territory('Other channel', 'dept-1', 'b2c');
        await f.dataSource.query(`UPDATE territory SET status = 'inactive' WHERE name = 'same'`);
        f.state.scope = { kind: 'department', administratorId: '1' };
        const channelId = Number(far.channelId);
        const all = await f.targets.list(f.ctx, channelId, {});
        expect(all.items.map(i => i.name)).toEqual(['Far', 'from', 'other']);
        expect(Object.keys(all.items[0]).sort()).toEqual([
            'departmentName',
            'headAdministratorId',
            'id',
            'name',
        ]);
        expect((await f.targets.list(f.ctx, channelId, { search: 'fa' })).items).toHaveLength(1);
    });

    it('a transfer to a territory of another department names its head', async () => {
        const far = Number((await f.territory('Far', 'dept-9', 'b2b', '5')).id);
        f.state.scope = { kind: 'department', administratorId: '1' };
        expect(await f.transfers.preview(f.ctx, from, far)).toEqual({
            effectiveDate: firstDayOfNextMonth(todayIso()),
            receivingHeadAdministratorId: '5',
            receivingHeadName: 'Person 5',
        });
    });
});

describe('cancel and scope', () => {
    it('cancels a draft without the service and a submitted request through the port', async () => {
        const cp = await member(from);
        const drafted = await draft(toOtherHead, [cp]);
        await f.transfers.cancel(f.ctx, drafted);
        expect(f.port.cancelled).toEqual([]);
        const submitted = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, submitted);
        await f.transfers.cancel(f.ctx, submitted);
        expect(f.port.cancelled).toEqual([submitted]);
        expect(await statusOf(submitted)).toBe('cancelled');
        await expect(f.transfers.cancel(f.ctx, submitted)).rejects.toThrow(/already cancelled/);
    });

    it('a result after the author cancelled changes nothing', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        await f.transfers.cancel(f.ctx, id);
        const result = await f.transferApply.applyDecision(f.ctx, {
            transferId: id,
            version: 1,
            outcome: 'approved',
            comment: null,
        });
        expect(result.applied).toBe(false);
        expect(await openTerritory(cp)).toBe(from);
    });

    it('a head whose team does not lead the source territory cannot move from it', async () => {
        const cp = await member(from);
        f.state.scope = { kind: 'department', administratorId: '3' };
        await expect(draft(toOtherHead, [cp])).rejects.toBeInstanceOf(EntityNotFoundError);
    });

    it('lists the requests of a territory, as source and as target', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        expect((await f.transferRead.list(f.ctx, from, {})).items.map(i => i.id)).toEqual([
            String(id),
        ]);
        expect((await f.transferRead.list(f.ctx, toOtherHead, {})).totalItems).toBe(1);
        expect((await f.transferRead.list(f.ctx, toSameHead, {})).totalItems).toBe(0);
    });
});
