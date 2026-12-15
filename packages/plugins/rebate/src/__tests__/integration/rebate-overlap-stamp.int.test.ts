import { describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import type { SaveDraftInput } from '../../rebate-agreement.service';
import { readOverlapItem } from '../../overlap/rebate-overlap-documents';
import {
    agreements,
    ctx,
    db,
    draft,
    installAssortmentHarness,
    overlaps,
    overlapPort,
    PARTNER,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: every payout field of a document is part of its fingerprint, so a changed one is no longer covered.
const turnover = (patch: Record<string, unknown> = {}): SaveDraftInput =>
    draft({
        templateUuid: TURNOVER_TEMPLATE,
        metric: 'turnover',
        scale: [{ threshold: 0, ratePercent: 1 }],
        assortment: null,
        ...patch,
    });
const stampOf = async (uuid: string): Promise<string> =>
    (await readOverlapItem(createTestConnection(db), ctx, 'agreement', uuid))?.stamp ?? '';

const CHANGES: Array<[string, string]> = [
    ['currency', `currency = 'USD'`],
    ['periodFrom', `"periodFrom" = '2027-02-01'`],
    ['periodTo', `"periodTo" = '2027-11-30'`],
    ['settlementInterval', `"settlementInterval" = 'month'`],
    ['metric', `metric = 'assortment'`],
    ['scale', `scale = '[{"threshold": 0, "ratePercent": 2}]'::jsonb`],
    ['limitAmount', `"limitAmount" = 900`],
    ['goalAmount', `"goalAmount" = 5000`],
    ['goalPartnerCommitmentUuid', `"goalPartnerCommitmentUuid" = gen_random_uuid()`],
    ['assortment', `assortment = '{"target": 1, "items": []}'::jsonb`],
    ['recipientCounterpartyId', `"recipientCounterpartyId" = 7`],
    ['scopeUuid', `"scopeUuid" = gen_random_uuid()`],
    ['templateVersion', `"templateVersion" = 9`],
    ['version', `version = 9`],
];

describe('the fingerprint of an overlap document (#503)', () => {
    it.each(CHANGES)('changes with %s', async (_field, set) => {
        const uuid = await agreements.saveDraft(ctx, turnover(), null);
        const before = await stampOf(uuid);
        await db.query(`UPDATE rebate_agreement SET ${set} WHERE uuid = $1`, [uuid]);
        expect(await stampOf(uuid)).not.toBe(before);
    });

    it('changes with a new version of its counterparty conditions, not with its state', async () => {
        const uuid = await agreements.saveDraft(ctx, turnover(), null);
        const before = await stampOf(uuid);
        await db.query(
            `UPDATE rebate_agreement SET status = 'active', "publishedToClient" = true WHERE uuid = $1`,
            [uuid],
        );
        expect(await stampOf(uuid)).toBe(before);
        await db.query(
            `INSERT INTO applicability_scope ("ownerUuid", purpose, version) VALUES ($1, 'counterparties', 2)`,
            [uuid],
        );
        expect(await stampOf(uuid)).not.toBe(before);
    });

    it('has no total payout when the documents have different currencies', async () => {
        overlapPort.register({ enqueue: async () => undefined });
        const live = await agreements.saveDraft(ctx, turnover({ limitAmount: 500 }), null);
        await db.query(`UPDATE rebate_agreement SET status = 'active' WHERE uuid = $1`, [live]);
        const other = await agreements.saveDraft(ctx, turnover({ limitAmount: 700 }), null);
        await db.query(`UPDATE rebate_agreement SET currency = 'USD' WHERE uuid = $1`, [other]);
        const preview = await overlaps.preview(ctx, {
            partnerUuid: PARTNER,
            kind: 'agreement',
            uuid: other,
        });
        expect(preview.items).toHaveLength(2);
        expect(preview.totalPayout).toBeNull();
    });
});
