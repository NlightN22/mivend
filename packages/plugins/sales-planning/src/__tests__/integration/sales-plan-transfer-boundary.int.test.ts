import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { channelLockKey, Territory, TerritoryTransferRequest } from '@mivend/plugin-territories';
import { dropTestSchema, withAggregateLock } from 'shared';

import { COMPOSITION_CHANGED } from '../../composition-errors';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: a transfer dated by the approved plans, and a move racing a plan submit under the channel lock.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_transfer_boundary');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const iso = (date: Date): string => date.toISOString().slice(0, 10);
const now = new Date();
const monthStart = (offset: number): string =>
    iso(new Date(Date.UTC(now.getFullYear(), now.getMonth() + offset, 1)));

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

describe('the boundary from the approved plans', () => {
    it('rolls a late approval to the first day of next month without an approved plan', async () => {
        const id = await submittedMove();
        await approve(id);
        expect(await moved(id)).toEqual({ status: 'approved', effectiveDate: monthStart(1) });
    });

    it('waits for the end of an approved plan of the target that covers today; a draft does not count', async () => {
        const id = await submittedMove();
        const [{ toTerritoryId }] = await f.dataSource.query(
            `SELECT "toTerritoryId" FROM "territory_transfer_request"`,
        );
        const insert = (number: string, end: string, effective: number | null): Promise<unknown> =>
            f.dataSource.query(
                `INSERT INTO "sales_plan" ("uuid", "number", "periodStart", "periodEnd", "departmentErpId", "ownerAdministratorId", "territoryId", "effectiveVersionId")
                 VALUES (gen_random_uuid(), $1, $2, $3, 'dept-1', '1', $4, $5)`,
                [number, monthStart(0), end, toTerritoryId, effective],
            );
        await insert('1', iso(new Date(Date.UTC(now.getFullYear(), now.getMonth() + 3, 0))), 1);
        await insert('2', iso(new Date(Date.UTC(now.getFullYear(), now.getMonth() + 9, 0))), null);
        await approve(id);
        expect(await moved(id)).toEqual({ status: 'approved', effectiveDate: monthStart(3) });
    });
});

describe('a move against a plan submit', () => {
    it('makes a submit that comes second see the scheduled move and refuse', async () => {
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
