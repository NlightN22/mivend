import { describe, expect, it } from 'vitest';

import {
    agreements,
    approvals,
    ctx,
    db,
    draft,
    failure,
    installAssortmentHarness,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: submit refuses a second live rebate of the partner on the same metric and period; no approval lifts it.
describe('submit refuses an overlap with a live rebate', () => {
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
    const statusOf = async (uuid: string): Promise<string> =>
        (await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [uuid]))[0].status;

    it('names the live rebate and keeps the second one a draft', async () => {
        const first = await turnover();
        await approvals.submit(ctx, first);
        const [{ number }] = await db.query(`SELECT number FROM rebate_agreement WHERE uuid = $1`, [
            first,
        ]);
        const second = await turnover();
        expect(await failure(approvals.submit(ctx, second))).toContain(`OVERLAP:${number}`);
        expect(await statusOf(second)).toBe('draft');
    });
});
