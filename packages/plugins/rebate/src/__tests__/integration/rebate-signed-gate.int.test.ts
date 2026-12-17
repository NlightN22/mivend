import { describe, expect, it } from 'vitest';

import {
    agreements,
    approvals,
    ctx,
    db,
    draft,
    failure,
    installAssortmentHarness,
    signedAnswer,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: where the signed-document gate sits in the agreement lifecycle (the gate itself: rebate-signed-documents).
describe('signed documents in the agreement lifecycle', () => {
    const turnover = (): Promise<string> =>
        agreements.saveDraft(
            ctx,
            draft({
                templateUuid: TURNOVER_TEMPLATE,
                metric: 'turnover',
                scale: [{ threshold: 0, ratePercent: 1 }],
                assortment: null,
            }),
            null,
        );
    const statusOf = async (uuid: string): Promise<{ status: string; version: number }> =>
        (await db.query(`SELECT status, version FROM rebate_agreement WHERE uuid = $1`, [uuid]))[0];

    it('keeps the draft and sends nothing to approval when a covered contract has no document', async () => {
        const uuid = await turnover();
        signedAnswer.refuse = true;
        expect(await failure(approvals.submit(ctx, uuid))).toBe('SIGNED_DOCUMENT_REQUIRED:7');
        expect(await statusOf(uuid)).toEqual({ status: 'draft', version: 1 });
    });

    it('activates an approved agreement whose documents are in place', async () => {
        const uuid = await turnover();
        await approvals.submit(ctx, uuid);
        expect(
            await approvals.applyDecision(ctx, {
                agreementUuid: uuid,
                version: 1,
                outcome: 'approved',
            }),
        ).toEqual({
            applied: true,
        });
        expect(await statusOf(uuid)).toEqual({ status: 'active', version: 1 });
    });

    it('returns an approved agreement to the draft as the next version when a document went missing meanwhile', async () => {
        const uuid = await turnover();
        await approvals.submit(ctx, uuid);
        signedAnswer.blocked = true;
        await approvals.applyDecision(ctx, {
            agreementUuid: uuid,
            version: 1,
            outcome: 'approved',
        });
        expect(await statusOf(uuid)).toEqual({ status: 'draft', version: 2 });
    });
});
