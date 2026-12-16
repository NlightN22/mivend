import { beforeEach, describe, expect, it } from 'vitest';

import type { SaveDraftInput } from '../../rebate-agreement.service';
import {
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
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: the decision on an overlap approval, its fingerprint check and the partner lock.
const turnover = (ratePercent: number): SaveDraftInput =>
    draft({
        templateUuid: TURNOVER_TEMPLATE,
        metric: 'turnover',
        scale: [{ threshold: 0, ratePercent }],
        assortment: null,
    });
const request = (uuid: string): Promise<string> =>
    overlaps.request(
        ctx,
        {
            partnerUuid: PARTNER,
            kind: 'agreement',
            uuid,
            mode: 'stacking',
            capPercent: null,
            priority: [],
        },
        null,
    );
const statusOf = async (uuid: string): Promise<string> =>
    (await db.query(`SELECT status FROM rebate_overlap_approval WHERE uuid = $1`, [uuid]))[0]
        .status;
const liveAndDraft = async (): Promise<{ live: string; draftUuid: string }> => {
    const live = await agreements.saveDraft(ctx, turnover(1), null);
    expect(await failure(approvals.submit(ctx, live))).toBe('ok');
    await activate(live);
    return { live, draftUuid: await agreements.saveDraft(ctx, turnover(3), null) };
};

describe('deciding an overlap approval (#503)', () => {
    beforeEach(() => overlapPort.register({ enqueue: async () => undefined }));

    it('approves, and the filing it covers goes through', async () => {
        const { draftUuid } = await liveAndDraft();
        const overlap = await request(draftUuid);
        expect(await overlaps.applyDecision(ctx, overlap, 'approved', 'w-1')).toEqual({
            applied: true,
        });
        expect(await statusOf(overlap)).toBe('approved');
        expect(await failure(approvals.submit(ctx, draftUuid))).toBe('ok');
    });

    it('rejects, and the guard stays strict', async () => {
        const { draftUuid } = await liveAndDraft();
        const overlap = await request(draftUuid);
        await overlaps.applyDecision(ctx, overlap, 'rejected', null);
        expect(await statusOf(overlap)).toBe('rejected');
        expect(await failure(approvals.submit(ctx, draftUuid))).toMatch(/^OVERLAP:/);
    });

    it('supersedes instead of approving when a covered document changed after filing', async () => {
        const { draftUuid } = await liveAndDraft();
        const overlap = await request(draftUuid);
        await agreements.saveDraft(ctx, { ...turnover(4), uuid: draftUuid }, null);
        await overlaps.applyDecision(ctx, overlap, 'approved', null);
        expect(await statusOf(overlap)).toBe('superseded');
        expect(await failure(approvals.submit(ctx, draftUuid))).toMatch(/^OVERLAP:/);
    });

    it('a repeated decision changes nothing, and an unknown approval is not applied', async () => {
        const { draftUuid } = await liveAndDraft();
        const overlap = await request(draftUuid);
        await overlaps.applyDecision(ctx, overlap, 'approved', 'w-1');
        expect(await overlaps.applyDecision(ctx, overlap, 'approved', 'w-1')).toMatchObject({
            applied: false,
        });
        expect(await overlaps.applyDecision(ctx, overlap, 'rejected', null)).toMatchObject({
            applied: false,
        });
        expect(await statusOf(overlap)).toBe('approved');
        expect(
            await overlaps.applyDecision(
                ctx,
                '00000000-0000-4000-8000-000000000000',
                'approved',
                null,
            ),
        ).toMatchObject({ applied: false });
    });

    it('a newer approved overlap replaces the older one that shares a document', async () => {
        const { live, draftUuid } = await liveAndDraft();
        const first = await request(draftUuid);
        await overlaps.applyDecision(ctx, first, 'approved', null);
        expect(await failure(approvals.submit(ctx, draftUuid))).toBe('ok');
        await activate(draftUuid);
        const second = await overlaps.request(
            ctx,
            {
                partnerUuid: PARTNER,
                kind: 'agreement',
                uuid: live,
                mode: 'largest-benefit',
                capPercent: null,
                priority: [],
            },
            null,
        );
        await overlaps.applyDecision(ctx, second, 'approved', null);
        expect([await statusOf(first), await statusOf(second)]).toEqual(['superseded', 'approved']);
    });

    it('two conflicting decisions at once apply exactly one', async () => {
        const { draftUuid } = await liveAndDraft();
        const overlap = await request(draftUuid);
        const results = await Promise.all([
            overlaps.applyDecision(ctx, overlap, 'approved', null),
            overlaps.applyDecision(ctx, overlap, 'rejected', null),
        ]);
        expect(results.filter(r => r.applied)).toHaveLength(1);
    });

    it('a decision and a filing at once end consistent, whichever comes first', async () => {
        const { draftUuid } = await liveAndDraft();
        const overlap = await request(draftUuid);
        const [decision, filing] = await Promise.all([
            overlaps.applyDecision(ctx, overlap, 'approved', null),
            failure(approvals.submit(ctx, draftUuid)),
        ]);
        expect(decision).toEqual({ applied: true });
        const [row] = await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [
            draftUuid,
        ]);
        if (filing === 'ok') expect(row.status).toBe('approval');
        else {
            expect(filing).toMatch(/^OVERLAP:/);
            expect(row.status).toBe('draft');
            expect(await failure(approvals.submit(ctx, draftUuid))).toBe('ok');
        }
    });
});
