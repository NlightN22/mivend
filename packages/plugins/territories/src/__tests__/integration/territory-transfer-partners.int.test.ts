import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, mirrorPartnerOf } from 'shared';

import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { createFixture, type Fixture } from './fixture';
import { transferHelpers } from './transfer-helpers';

// Real Postgres: the partner is the unit of a transfer; the snapshot, the scope and the legacy refusal.
let f: Fixture;
let from: number;
let toSameHead: number;
let toOtherHead: number;

const { openTerritory, statusOf, member, approve } = transferHelpers(() => f);

async function draft(toId: number, counterpartyIds: number[]): Promise<number> {
    const row = await f.transfers.create(f.ctx, {
        fromTerritoryId: String(from),
        toTerritoryId: String(toId),
        counterpartyIds: counterpartyIds.map(String),
        reason: 'Rebalance',
    });
    return Number(row.id);
}

beforeAll(async () => {
    f = await createFixture('territories_transfer_partners');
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

describe('partners are the unit', () => {
    it('snapshots the partners and the counterparties behind them and moves the partner members', async () => {
        const [a, b] = [await member(from), await member(from)];
        const partnerId = await mirrorPartnerOf(f.dataSource, a);
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "partnerId" = ${partnerId} WHERE "counterpartyId" = ${b}`,
        );
        const id = await draft(toOtherHead, [a]);
        const row = await f.dataSource
            .getRepository(TerritoryTransferRequest)
            .findOneByOrFail({ id });
        expect(row.partners.map(p => p.partnerId)).toEqual([partnerId]);
        expect(row.partners[0]).toMatchObject({ number: expect.stringMatching(/^\d+$/) });
        expect(row.counterparties.map(c => c.counterpartyId).sort()).toEqual([a, b].sort());
        await f.transfers.submit(f.ctx, id);
        expect((await approve(id)).applied).toBe(true);
        expect(await openTerritory(a)).toBe(toOtherHead);
        expect(await openTerritory(b)).toBe(toOtherHead);
    });

    it('refuses a request without partners at submit and fails it on a result', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.dataSource.query(`UPDATE territory_transfer_request SET partners = '[]'`);
        await expect(f.transfers.submit(f.ctx, id)).rejects.toThrow(/TRANSFER_LEGACY_KEY/);
        await f.dataSource.query(`UPDATE territory_transfer_request SET status = 'submitted'`);
        await approve(id);
        expect(await statusOf(id)).toBe('failed');
        expect(await openTerritory(cp)).toBe(from);
    });

    it('refuses a partner outside the caller partner scope', async () => {
        const cp = await member(from);
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['5'];
        await expect(draft(toOtherHead, [cp])).rejects.toThrow();
    });

    it('shows the partner number and name only inside the partner scope', async () => {
        const cp = await member(from);
        await draft(toOtherHead, [cp]);
        const [visible] = (await f.transferRead.list(f.ctx, from, {})).items;
        expect(visible.partners[0].number).toMatch(/^\d+$/);
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['5'];
        const [masked] = (await f.transferRead.list(f.ctx, from, {})).items;
        expect(masked.partners[0]).toMatchObject({ number: null, name: null });
    });

    it('an approved move racing an add of the same partner elsewhere leaves one open primary member', async () => {
        const cp = await member(from);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        const partnerId = await mirrorPartnerOf(f.dataSource, cp);
        await Promise.allSettled([
            approve(id),
            f.partners.members.add(f.ctx, toSameHead, [partnerId]),
        ]);
        const open = (
            await f.dataSource.query(
                `SELECT "territoryId" FROM partner_territory_member WHERE "partnerId" = $1 AND "validTo" IS NULL AND kind = 'primary'`,
                [partnerId],
            )
        ).length;
        expect(open).toBe(1);
    });

    it('rebuilds the counterparty list at submit', async () => {
        const cp = await member(from);
        const extra = Number((await f.counterparty(true)).id);
        const id = await draft(toOtherHead, [cp]);
        await f.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, '2020-01-01')`,
            [await mirrorPartnerOf(f.dataSource, cp), extra],
        );
        await f.transfers.submit(f.ctx, id);
        const row = await f.dataSource
            .getRepository(TerritoryTransferRequest)
            .findOneByOrFail({ id });
        expect(row.counterparties.map(c => c.counterpartyId).sort()).toEqual([cp, extra].sort());
    });

    it('refuses to apply when the counterparties behind the partners changed since submit', async () => {
        const cp = await member(from);
        const extra = Number((await f.counterparty(true)).id);
        const id = await draft(toOtherHead, [cp]);
        await f.transfers.submit(f.ctx, id);
        await f.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, '2020-01-01')`,
            [await mirrorPartnerOf(f.dataSource, cp), extra],
        );
        await approve(id);
        expect(await statusOf(id)).toBe('failed');
        expect(
            (await f.dataSource.getRepository(TerritoryTransferRequest).findOneByOrFail({ id }))
                .statusReason,
        ).toContain('TRANSFER_COUNTERPARTIES_CHANGED');
        expect(await openTerritory(cp)).toBe(from);
    });
});
