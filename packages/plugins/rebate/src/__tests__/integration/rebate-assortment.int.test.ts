import { describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import { RebateClientReadService } from '../../rebate-client-read.service';
import {
    accrual,
    agreements,
    approvals,
    activate,
    booked,
    setBought,
    ctx,
    db,
    draft,
    enqueued,
    facts,
    failure,
    installAssortmentHarness,
    settlements,
} from './rebate-assortment-harness';

installAssortmentHarness();

describe('assortment rebate on real Postgres', () => {
    it('stores the items under their catalog names and refuses an unknown one', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        const [row] = await db.query(`SELECT assortment FROM rebate_agreement WHERE uuid = $1`, [
            uuid,
        ]);
        expect(row.assortment).toEqual({
            target: 2,
            items: [
                { kind: 'product', erpId: 'p-1', name: 'Позиция один' },
                { kind: 'category', erpId: 'g-1', name: 'Группа' },
            ],
        });
        const unknown = draft({
            assortment: { target: 1, items: [{ kind: 'brand', entityId: '9' }] },
        });
        expect(await failure(agreements.saveDraft(ctx, unknown, null))).toContain(
            'ASSORTMENT_ITEM_UNKNOWN',
        );
    });

    it('files the agreement for approval once', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        expect(await failure(approvals.submit(ctx, uuid))).toBe('ok');
        expect(enqueued).toBe(1);
        const [row] = await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [uuid]);
        expect(row.status).toBe('approval');
    });

    it('accrues only when the target is met, reverses when returns undo it, books nothing unknown', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        await activate(uuid);
        expect(await accrual.accrue(ctx, uuid, '2027-01-10')).toBe('unknown');
        setBought({ '2027-01-01': 1 });
        expect(await accrual.accrue(ctx, uuid, '2027-01-20')).toBe('unchanged');
        setBought({ '2027-01-01': 2 });
        expect(await accrual.accrue(ctx, uuid, '2027-02-01')).toBe('accrued');
        setBought({ '2027-01-01': 1 });
        expect(await accrual.accrue(ctx, uuid, '2027-02-10')).toBe('reversed');
        expect(await booked()).toEqual([
            { amount: '2000', kind: 'accrual' },
            { amount: '-2000', kind: 'reversal' },
        ]);
        const counts = await db.query(`SELECT assortment FROM rebate_accrual_slice ORDER BY id`);
        expect(counts.map((r: { assortment: unknown }) => r.assortment)).toEqual([
            { met: 2, total: 2, target: 2 },
            { met: 1, total: 2, target: 2 },
        ]);
    });

    it('closes the ended interval and starts the next one from zero', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        await activate(uuid);
        setBought({ '2027-01-01': 2, '2027-04-01': 2 });
        await accrual.accrue(ctx, uuid, '2027-04-05');
        expect(await booked()).toEqual([
            { amount: '2000', kind: 'accrual' },
            { amount: '2000', kind: 'accrual' },
        ]);
        expect(await accrual.accrue(ctx, uuid, '2027-04-09')).toBe('unchanged');
    });

    it('settles each interval on its own turnover and subtracts nothing paid before', async () => {
        const uuid = await agreements.saveDraft(ctx, draft({ limitAmount: 3000 }), null);
        await activate(uuid);
        setBought({ '2027-01-01': 2, '2027-04-01': 1, '2027-07-01': 2 });
        await settlements.settleDue(ctx, uuid, '2027-10-01');
        await settlements.settleDue(ctx, uuid, '2027-10-02');
        const rows = await db.query(
            `SELECT "periodFrom"::text AS "from", amount::text, "settledBefore"::text AS before FROM rebate_settlement ORDER BY id`,
        );
        // The third quarter is cut by what is left of the limit; the unmet second one creates nothing.
        expect(rows).toEqual([
            { from: '2027-01-01', amount: '2000', before: '0' },
            { from: '2027-07-01', amount: '1000', before: '0' },
        ]);
        const [first] = await db.query(`SELECT assortment FROM rebate_settlement ORDER BY id`);
        expect(first.assortment).toEqual({ met: 2, total: 2, target: 2 });
    });

    it('shows a client its own item count and what is missing, without ERP ids, and nothing to a stranger', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        await activate(uuid);
        await db.query(`UPDATE rebate_agreement SET "publishedToClient" = true`);
        const year = new Date().getUTCFullYear();
        await db.query(`UPDATE rebate_agreement SET "periodFrom" = $1, "periodTo" = $2`, [
            `${year}-01-01`,
            `${year}-12-31`,
        ]);
        setBought(
            Object.fromEntries(['01', '04', '07', '10'].map(month => [`${year}-${month}-01`, 1])),
        );
        const client = new RebateClientReadService(createTestConnection(db), facts);
        const own = await client.progress({ activeUserId: 11 } as never, uuid);
        expect(own).toMatchObject({ ratePercent: 0, amountIfEndedNow: 0, goalPercent: null });
        expect(own?.assortment).toMatchObject({ bought: 1, target: 2, total: 2, met: false });
        expect(own?.assortment?.missing.map(i => i.name)).toEqual(['Группа']);
        expect(await client.progress({ activeUserId: 12 } as never, uuid)).toBeNull();
    });
});
