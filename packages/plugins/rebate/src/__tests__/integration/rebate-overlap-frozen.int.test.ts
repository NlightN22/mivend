import { beforeAll, describe, expect, it } from 'vitest';
import { createTestConnection, withAggregateLock } from 'shared';

import { partnerLockKey } from '../../rebate-basis';
import type { SaveDraftInput } from '../../rebate-agreement.service';
import {
    accrual,
    activate,
    agreements,
    approvals,
    ctx,
    db,
    draft,
    facts,
    failure,
    installAssortmentHarness,
    overlapPort,
    overlaps,
    PARTNER,
    scopes,
    settlements,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: document A wins the first quarter and is settled, then B overtakes; the paid quarter stays, later ones follow B.
// The turnover of a document is told by the tag in its excluded goods (excluded goods never make two scopes "apart").
const TURNOVER: Record<string, (to: string) => number> = {
    a: () => 100_000,
    b: to => (to < '2027-04-01' ? 50_000 : 400_000),
};
beforeAll(() =>
    facts.register({
        turnover: async (_c, _p, _cur, _from, to, filter) => ({
            amount: TURNOVER[filter?.exclude[0]?.productIds?.[0] ?? 'a'](to),
            dataDate: new Date('2027-08-01T00:00:00Z'),
        }),
        boughtItems: async () => null,
    }),
);

const turnover = (): SaveDraftInput =>
    draft({
        templateUuid: TURNOVER_TEMPLATE,
        metric: 'turnover',
        scale: [{ threshold: 0, ratePercent: 2 }],
        assortment: null,
    });
const tag = (uuid: string, name: string): void => {
    scopes[uuid] = { counterpartyIds: null, include: [], exclude: [{ productIds: [name] }] };
};
async function approvedPair(): Promise<{ a: string; b: string }> {
    overlapPort.register({ enqueue: async () => undefined });
    const a = await agreements.saveDraft(ctx, turnover(), null);
    tag(a, 'a');
    expect(await failure(approvals.submit(ctx, a))).toBe('ok');
    await activate(a);
    const b = await agreements.saveDraft(ctx, turnover(), null);
    tag(b, 'b');
    const overlap = await overlaps.request(
        ctx,
        {
            partnerUuid: PARTNER,
            kind: 'agreement',
            uuid: b,
            mode: 'largest-benefit',
            capPercent: null,
            priority: [],
        },
        null,
    );
    await overlaps.applyDecision(ctx, overlap, 'approved', null);
    expect(await failure(approvals.submit(ctx, b))).toBe('ok');
    await activate(b);
    return { a, b };
}
const settlementRows = (): Promise<
    Array<{ agreementUuid: string; periodTo: string; amount: number; uuid: string }>
> =>
    db.query(
        `SELECT "agreementUuid", "periodTo"::text AS "periodTo", amount::int AS amount, uuid FROM rebate_settlement WHERE kind = 'regular' ORDER BY "periodTo", amount`,
    );
const accruedOf = async (uuid: string): Promise<number> =>
    Number(
        (
            await db.query(
                `SELECT COALESCE(SUM("amountAccrued"), 0) AS s FROM rebate_accrual_slice WHERE "agreementUuid" = $1`,
                [uuid],
            )
        )[0].s,
    );

describe('a settled interval of an overlap stays when the winner changes (#503)', () => {
    it('keeps the paid quarter, follows the new winner later, and repeats and races change nothing', async () => {
        const { a, b } = await approvedPair();
        await accrual.accrue(ctx, a, '2027-03-31');
        await accrual.accrue(ctx, b, '2027-03-31');
        await settlements.settleDue(ctx, a, '2027-04-05');
        await settlements.settleDue(ctx, b, '2027-04-05');
        const first = await settlementRows();
        expect(first.map(r => [r.agreementUuid, r.amount])).toEqual([[a, 2_000]]);

        for (const day of ['2027-06-30', '2027-06-30']) {
            await Promise.all([accrual.accrue(ctx, a, day), accrual.accrue(ctx, b, day)]);
        }
        await Promise.all([
            settlements.settleDue(ctx, a, '2027-07-05'),
            settlements.settleDue(ctx, b, '2027-07-05'),
            settlements.settleDue(ctx, b, '2027-07-05'),
        ]);
        const after = await settlementRows();
        expect(after.find(r => r.agreementUuid === a && r.periodTo < '2027-04-01')).toEqual(
            first[0],
        );
        expect(after.filter(r => r.agreementUuid === a)).toHaveLength(1);
        expect(after.filter(r => r.agreementUuid === b).map(r => r.amount)).toEqual([6_000]);
        expect(
            (await db.query(`SELECT 1 FROM rebate_settlement WHERE kind = 'recovery'`)).length,
        ).toBe(0);
        expect([await accruedOf(a), await accruedOf(b)]).toEqual([2_000, 6_000]);

        await settlements.settleDue(ctx, a, '2027-07-05');
        await settlements.settleDue(ctx, b, '2027-07-05');
        await accrual.accrue(ctx, b, '2027-06-30');
        expect((await settlementRows()).length).toBe(after.length);
        expect([await accruedOf(a), await accruedOf(b)]).toEqual([2_000, 6_000]);
    });
});

const waiterAppears = async (): Promise<void> => {
    for (let i = 0; i < 100; i += 1) {
        const rows = await db.query(
            `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted LIMIT 1`,
        );
        if (rows.length > 0) return;
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('the run never waited for the partner lock');
};

describe('the basis used under the partner lock is the one read inside it (#503)', () => {
    it('skips a document suspended while the run waited for the lock', async () => {
        const a = await agreements.saveDraft(ctx, turnover(), null);
        tag(a, 'a');
        expect(await failure(approvals.submit(ctx, a))).toBe('ok');
        await activate(a);
        let release: () => void = () => undefined;
        const held = new Promise<void>(resolve => (release = resolve));
        let locked: () => void = () => undefined;
        const isLocked = new Promise<void>(resolve => (locked = resolve));
        const holder = withAggregateLock(
            createTestConnection(db),
            ctx,
            partnerLockKey(PARTNER),
            async () => {
                locked();
                await held;
            },
        );
        await isLocked;
        const run = accrual.accrue(ctx, a, '2027-03-31');
        await waiterAppears();
        await db.query(`UPDATE rebate_agreement SET status = 'suspended' WHERE uuid = $1`, [a]);
        release();
        await holder;
        expect(await run).toBe('skipped');
        expect(await accruedOf(a)).toBe(0);
    });
});
