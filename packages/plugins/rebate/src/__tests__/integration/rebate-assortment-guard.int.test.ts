import { describe, expect, it } from 'vitest';

import type { SaveDraftInput } from '../../rebate-agreement.service';
import type { RebateTurnoverFilter } from '../../rebate-turnover-filter';
import {
    agreements,
    approvals,
    ctx,
    db,
    draft,
    failure,
    installAssortmentHarness,
    scopes,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

describe('the guard against paying twice (#503) on real Postgres', () => {
    const turnoverDraft = (patch: Record<string, unknown> = {}): SaveDraftInput =>
        draft({
            templateUuid: TURNOVER_TEMPLATE,
            metric: 'turnover',
            scale: [{ threshold: 0, ratePercent: 1 }],
            assortment: null,
            ...patch,
        });
    const goods = (...productIds: string[]): RebateTurnoverFilter => ({
        counterpartyIds: null,
        include: [{ productIds }],
        exclude: [],
    });
    const numberOf = async (uuid: string): Promise<string> =>
        (await db.query(`SELECT number FROM rebate_agreement WHERE uuid = $1`, [uuid]))[0].number;

    it('refuses a second agreement of another metric whose period and unknown scope overlap', async () => {
        const turnover = await agreements.saveDraft(ctx, turnoverDraft(), null);
        const assortment = await agreements.saveDraft(ctx, draft(), null);
        expect(await failure(approvals.submit(ctx, turnover))).toBe('ok');
        expect(await failure(approvals.submit(ctx, assortment))).toBe(
            `OVERLAP:${await numberOf(turnover)}`,
        );
        const [row] = await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [
            assortment,
        ]);
        expect(row.status).toBe('draft');
    });

    it('files when the period is apart or the goods are provably apart', async () => {
        const turnover = await agreements.saveDraft(ctx, turnoverDraft(), null);
        expect(await failure(approvals.submit(ctx, turnover))).toBe('ok');
        const later = await agreements.saveDraft(
            ctx,
            draft({ periodFrom: '2028-01-01', periodTo: '2028-12-31' }),
            null,
        );
        expect(await failure(approvals.submit(ctx, later))).toBe('ok');
        const apart = await agreements.saveDraft(ctx, draft(), null);
        scopes[turnover] = goods('p-a');
        scopes[apart] = goods('p-b');
        expect(await failure(approvals.submit(ctx, apart))).toBe('ok');
    });

    it('refuses when the goods overlap, and when an agreement is in the same scope', async () => {
        const turnover = await agreements.saveDraft(ctx, turnoverDraft(), null);
        expect(await failure(approvals.submit(ctx, turnover))).toBe('ok');
        const assortment = await agreements.saveDraft(ctx, draft(), null);
        scopes[turnover] = goods('p-a', 'p-b');
        scopes[assortment] = goods('p-b');
        expect(await failure(approvals.submit(ctx, assortment))).toBe(
            `OVERLAP:${await numberOf(turnover)}`,
        );
    });
});
