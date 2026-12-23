import { describe, expect, it } from 'vitest';

import {
    agreements,
    ctx,
    db,
    draft,
    failure,
    installAssortmentHarness,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();

// Real Postgres: the funding shares of an agreement are stored as information and validated (#529).
describe('agreement funding shares', () => {
    const save = (patch: Record<string, unknown>): Promise<string> =>
        agreements.saveDraft(
            ctx,
            draft({
                templateUuid: TURNOVER_TEMPLATE,
                metric: 'turnover',
                scale: [{ threshold: 0, ratePercent: 1 }],
                assortment: null,
                ...patch,
            }),
            null,
        );
    const row = async (uuid: string): Promise<Record<string, unknown>> =>
        (
            await db.query(
                `SELECT "belowFloorAllowed", "fundingOwnPercent"::float8 AS own, "fundingSupplierPercent"::float8 AS supplier
                   FROM rebate_agreement WHERE uuid = $1`,
                [uuid],
            )
        )[0];

    it('stores both shares and the attribute, and clears the shares when omitted', async () => {
        const uuid = await save({
            belowFloorAllowed: true,
            fundingOwnPercent: 25,
            fundingSupplierPercent: 75,
        });
        expect(await row(uuid)).toEqual({ belowFloorAllowed: true, own: 25, supplier: 75 });
        await save({ uuid });
        expect(await row(uuid)).toEqual({ belowFloorAllowed: true, own: null, supplier: null });
    });

    it.each([
        [{ fundingSupplierPercent: -5 }],
        [{ fundingOwnPercent: 50, fundingSupplierPercent: 40 }],
    ])('refuses %j and saves nothing', async shares => {
        expect(await failure(save(shares))).toBe('INVALID:FUNDING_INVALID');
        expect((await db.query(`SELECT 1 FROM rebate_agreement`)).length).toBe(0);
    });
});
