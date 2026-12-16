import { beforeEach, describe, expect, it } from 'vitest';

import type { SaveDraftInput } from '../../rebate-agreement.service';
import { RebateOverlapError } from '../../overlap/rebate-overlap-types';
import type { OverlapMode } from '../../overlap/rebate-overlap-policy';
import {
    accrual,
    activate,
    agreements,
    approvals,
    ctx,
    db,
    draft,
    failure,
    installAssortmentHarness,
    overlapPort,
    overlaps,
    PARTNER,
    settlements,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: two turnover agreements of one partner pay 1% and 3% on the same 100000 turnover (1000 and 3000).
const turnover = (ratePercent: number, limitAmount: number | null = null): SaveDraftInput =>
    draft({
        templateUuid: TURNOVER_TEMPLATE,
        metric: 'turnover',
        scale: [{ threshold: 0, ratePercent }],
        assortment: null,
        limitAmount,
    });
const fileAgreement = async (rate: number, limit: number | null = null): Promise<string> => {
    const uuid = await agreements.saveDraft(ctx, turnover(rate, limit), null);
    expect(await failure(approvals.submit(ctx, uuid))).toBe('ok');
    await activate(uuid);
    return uuid;
};
const request = (
    uuid: string,
    mode: OverlapMode,
    capPercent: number | null = null,
): Promise<string> =>
    overlaps.request(
        ctx,
        { partnerUuid: PARTNER, kind: 'agreement', uuid, mode, capPercent, priority: [] },
        null,
    );
const decide = (
    uuid: string,
    outcome: 'approved' | 'rejected' = 'approved',
): ReturnType<typeof overlaps.applyDecision> =>
    overlaps.applyDecision(ctx, uuid, outcome, 'work-1');
// A is live and paying 1%, B is a draft filed after the overlap approval.
async function approvedPair(
    mode: OverlapMode,
    capPercent: number | null = null,
): Promise<{ a: string; b: string; overlap: string }> {
    const a = await fileAgreement(1);
    const b = await agreements.saveDraft(ctx, turnover(3), null);
    const overlap = await request(b, mode, capPercent);
    expect(await decide(overlap)).toEqual({ applied: true });
    expect(await failure(approvals.submit(ctx, b))).toBe('ok');
    await activate(b);
    return { a, b, overlap };
}
const accrued = async (uuid: string): Promise<number> =>
    Number(
        (
            await db.query(
                `SELECT COALESCE(SUM("amountAccrued"), 0) AS s FROM rebate_accrual_slice WHERE "agreementUuid" = $1`,
                [uuid],
            )
        )[0].s,
    );

describe('overlapping rebates of one partner under a compatibility policy (#503)', () => {
    let sent = 0;
    beforeEach(() => {
        sent = 0;
        overlapPort.register({ enqueue: async () => void (sent += 1) });
    });

    it('stays refused without an approval and sends nothing when approvals are unavailable', async () => {
        const a = await fileAgreement(1);
        const b = await agreements.saveDraft(ctx, turnover(3), null);
        expect(await failure(approvals.submit(ctx, b))).toMatch(/^OVERLAP:/);
        overlapPort.register(null as never);
        await expect(request(b, 'largest-benefit')).rejects.toThrow(RebateOverlapError);
        expect((await db.query(`SELECT 1 FROM rebate_overlap_approval`)).length).toBe(0);
        expect(a).toBeTruthy();
    });

    it('files the set with the total payout, unknown when a document has no limit', async () => {
        await fileAgreement(1, 500);
        const b = await agreements.saveDraft(ctx, turnover(3, 700), null);
        const preview = await overlaps.preview(ctx, {
            partnerUuid: PARTNER,
            kind: 'agreement',
            uuid: b,
        });
        expect(preview.items).toHaveLength(2);
        expect(preview.totalPayout).toBe(1_200);
        const open = await agreements.saveDraft(ctx, turnover(3), null);
        expect(
            (await overlaps.preview(ctx, { partnerUuid: PARTNER, kind: 'agreement', uuid: open }))
                .totalPayout,
        ).toBeNull();
    });

    it('lifts the guard only after the approval is approved, and a changed document is not covered', async () => {
        await fileAgreement(1);
        const b = await agreements.saveDraft(ctx, turnover(3), null);
        const overlap = await request(b, 'stacking');
        expect(sent).toBe(1);
        expect(await failure(approvals.submit(ctx, b))).toMatch(/^OVERLAP:/);
        expect(await decide(overlap)).toEqual({ applied: true });
        await agreements.saveDraft(ctx, { ...turnover(4), uuid: b }, null);
        expect(await failure(approvals.submit(ctx, b))).toMatch(/^OVERLAP:/);
        await agreements.saveDraft(ctx, { ...turnover(3), uuid: b }, null);
        expect(await failure(approvals.submit(ctx, b))).toBe('ok');
    });

    it('a rejected approval and a second open request change nothing', async () => {
        await fileAgreement(1);
        const b = await agreements.saveDraft(ctx, turnover(3), null);
        const overlap = await request(b, 'stacking');
        await expect(request(b, 'stacking')).rejects.toThrow(RebateOverlapError);
        expect(await decide(overlap, 'rejected')).toEqual({ applied: true });
        expect(await decide(overlap)).toMatchObject({ applied: false });
        expect(await failure(approvals.submit(ctx, b))).toMatch(/^OVERLAP:/);
    });

    it('two concurrent requests for one document leave exactly one open', async () => {
        await fileAgreement(1);
        const b = await agreements.saveDraft(ctx, turnover(3), null);
        const results = await Promise.allSettled([request(b, 'stacking'), request(b, 'cap', 4)]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect((await db.query(`SELECT 1 FROM rebate_overlap_approval`)).length).toBe(1);
    });

    it.each([
        ['largest-benefit', null, 0, 3_000],
        ['stacking', null, 1_000, 3_000],
        ['cap', 3.5, 875, 2_625],
    ] as const)('accrues under %s and records the decision trace', async (mode, cap, a1, b1) => {
        const { a, b, overlap } = await approvedPair(mode, cap);
        await accrual.accrue(ctx, a, '2027-03-31');
        await accrual.accrue(ctx, b, '2027-03-31');
        expect(await accrued(a)).toBe(a1);
        expect(await accrued(b)).toBe(b1);
        const [slice] = await db.query(
            `SELECT "overlapTrace" AS trace FROM rebate_accrual_slice WHERE "agreementUuid" = $1`,
            [b],
        );
        expect(slice.trace).toMatchObject({ approvalUuid: overlap, mode });
        expect(slice.trace.entries.map((e: { target: number }) => e.target)).toEqual([
            1_000, 3_000,
        ]);
    });

    it('a repeat run books nothing more', async () => {
        const { a, b } = await approvedPair('stacking');
        await accrual.accrue(ctx, a, '2027-03-31');
        await accrual.accrue(ctx, b, '2027-03-31');
        expect(await accrual.accrue(ctx, b, '2027-03-31')).toBe('unchanged');
        expect(await accrued(b)).toBe(3_000);
    });

    it('a concurrent pair of runs on both documents books each share once', async () => {
        const { a, b } = await approvedPair('largest-benefit');
        await Promise.all([
            accrual.accrue(ctx, a, '2027-03-31'),
            accrual.accrue(ctx, b, '2027-03-31'),
        ]);
        expect([await accrued(a), await accrued(b)]).toEqual([0, 3_000]);
    });

    it('without an approval each document pays its own terms', async () => {
        const a = await fileAgreement(1);
        await accrual.accrue(ctx, a, '2027-03-31');
        expect(await accrued(a)).toBe(1_000);
    });

    it('settles the share and keeps the trace on the settlement', async () => {
        const { a, b } = await approvedPair('largest-benefit');
        await settlements.settleDue(ctx, a, '2028-01-05');
        await settlements.settleDue(ctx, b, '2028-01-05');
        const rows = await db.query(
            `SELECT "agreementUuid", amount::int AS amount, "overlapTrace" AS trace FROM rebate_settlement ORDER BY amount`,
        );
        expect(rows.map((r: { agreementUuid: string }) => r.agreementUuid)).toEqual([b]);
        expect(rows[0].amount).toBeGreaterThan(0);
        expect(rows[0].trace.mode).toBe('largest-benefit');
    });
});
