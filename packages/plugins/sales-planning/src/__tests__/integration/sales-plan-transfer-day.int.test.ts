import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { channelLockKey, Territory, TerritoryTransferRequest } from '@mivend/plugin-territories';
import { dropTestSchema, mirrorPartnerOf, withAggregateLock } from 'shared';

import { COMPOSITION_CHANGED } from '../../composition-errors';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: a transfer takes the day of its approval, and a move racing a plan submit under the channel lock.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_transfer_day');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const today = new Intl.DateTimeFormat('en-CA').format(new Date());

async function submittedMove(): Promise<number> {
    const target = await f.dataSource.getRepository(Territory).save(
        new Territory({
            name: 'target',
            departmentErpId: 'dept-1',
            channelId: f.channel,
            headAdministratorId: '2',
            type: 'primary',
        }),
    );
    const [customer] = await f.dataSource.query(
        `SELECT "id" FROM "counterparty" WHERE "erpId" = 'cp-1'`,
    );
    const row = await f.dataSource.getRepository(TerritoryTransferRequest).save(
        new TerritoryTransferRequest({
            number: '0010000001',
            fromTerritoryId: f.primary,
            toTerritoryId: Number(target.id),
            channelId: f.channel,
            partners: [
                {
                    partnerId: await mirrorPartnerOf(f.dataSource, customer.id),
                    partnerUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
                    number: '700000001',
                    name: 'mirror',
                },
            ],
            counterparties: [{ counterpartyId: customer.id, erpId: 'cp-1', name: 'cp-1' }],
            reason: 'Rebalance',
            effectiveDate: '2000-01-01',
            status: 'submitted',
            version: 1,
            initiatorAdministratorId: '1',
        }),
    );
    return Number(row.id);
}

const approve = (transferId: number, ctx = f.ctx): Promise<unknown> =>
    f.transfers.applyDecision(ctx, { transferId, version: 1, outcome: 'approved', comment: null });

const moved = async (id: number): Promise<{ status: string; effectiveDate: string }> =>
    (
        await f.dataSource.query(
            `SELECT "status", "effectiveDate"::text AS "effectiveDate" FROM "territory_transfer_request" WHERE "id" = $1`,
            [id],
        )
    )[0];

describe('the day of a transfer', () => {
    it.each(['2000-01-01', '2999-01-01'])(
        'is the day of the approval whatever day the request stored (%s)',
        async stored => {
            const id = await submittedMove();
            await f.dataSource.query(
                `UPDATE "territory_transfer_request" SET "effectiveDate" = $1`,
                [stored],
            );
            await approve(id);
            expect(await moved(id)).toEqual({ status: 'approved', effectiveDate: today });
        },
    );

    it('keeps the frozen composition of an approved plan, the former holder keeps the earlier days', async () => {
        const { versionId } = await f.createPlan();
        const frozen = (): Promise<unknown[]> =>
            f.dataSource.query(
                `SELECT * FROM "sales_plan_version_range" WHERE "versionId" = $1 ORDER BY id`,
                [versionId],
            );
        const before = await frozen();
        await approve(await submittedMove());
        expect(await frozen()).toEqual(before);
        const history = await f.dataSource.query(
            `SELECT "validFrom"::text AS "from", "validTo"::text AS "to" FROM "partner_territory_member"
             WHERE "territoryId" = $1`,
            [f.primary],
        );
        expect(history).toEqual([{ from: '2026-01-01', to: today }]);
    });
});

describe('a move against a plan submit', () => {
    it('makes a submit that comes second see the move and refuse', async () => {
        const { versionId } = await f.createPlan();
        const id = await submittedMove();
        let submitted: Promise<unknown> | undefined;
        let settled = false;
        await withAggregateLock(f.connection, f.ctx, channelLockKey(f.channel), async txCtx => {
            await approve(id, txCtx);
            submitted = f.submit(versionId).finally(() => (settled = true));
            submitted.catch(() => undefined);
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(settled).toBe(false);
        });
        await expect(submitted).rejects.toMatchObject({
            extensions: { code: COMPOSITION_CHANGED },
        });
    });

    it('ends consistently when both start at once', async () => {
        const { versionId } = await f.createPlan();
        const id = await submittedMove();
        const [submit, move] = await Promise.allSettled([f.submit(versionId), approve(id)]);
        expect(move.status).toBe('fulfilled');
        expect((await moved(id)).status).toBe('approved');
        const parts = await f.dataSource.query(`SELECT "status" FROM "sales_plan_part"`);
        if (submit.status === 'fulfilled') expect(parts).toEqual([{ status: 'submitted' }]);
        else {
            expect(submit.reason).toMatchObject({ extensions: { code: COMPOSITION_CHANGED } });
            expect(parts).toEqual([]);
        }
    });
});
