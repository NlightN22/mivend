import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestConnection } from 'shared';

import type { SaveDraftInput } from '../../rebate-agreement.service';
import { RebateClientReadService } from '../../rebate-client-read.service';
import { RebateReadService } from '../../rebate-read.service';
import {
    accrual,
    activate,
    agreements,
    approvals,
    booked,
    ctx,
    db,
    draft,
    facts,
    failure,
    GROWTH_TEMPLATE,
    growthBases,
    installAssortmentHarness,
    setTurnover,
    settlements,
    turnoverReads,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';

installAssortmentHarness();
// The rules read today's date: pin it so the fixtures' dates (2026/2027) mean the same on every day.
beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
});
afterAll(() => vi.useRealTimers());

const growth = (patch: Record<string, unknown> = {}): SaveDraftInput =>
    draft({
        templateUuid: GROWTH_TEMPLATE,
        metric: 'growth',
        assortment: null,
        scale: [
            { threshold: 10, ratePercent: 2 },
            { threshold: 20, ratePercent: 4 },
        ],
        growth: { basePeriod: 'year-before', minimumBase: null },
        ...patch,
    });
// The interval turnover is read from its own start; the base is read from the same dates a year before.
const Q1 = '2027-01-01';
const BASE_Q1 = '2026-01-01';
const settle = (uuid: string, today = '2027-04-02'): Promise<string[]> =>
    settlements.settleDue(ctx, uuid, today);
const settlementRows = (): Promise<
    Array<{ amount: string; figure: { effective: number } | null }>
> => db.query(`SELECT amount::text, "baseFigure" AS figure FROM rebate_settlement ORDER BY id`);
const baseRows = (): Promise<Array<{ effective: string; from: string }>> =>
    db.query(
        `SELECT "effectiveBase"::text AS effective, "baseFrom"::text AS "from" FROM rebate_growth_base ORDER BY id`,
    );

describe('growth rebate on real Postgres', () => {
    it('stores the agreed source and refuses terms that cannot be paid', async () => {
        const uuid = await agreements.saveDraft(
            ctx,
            growth({ growth: { basePeriod: 'previous', minimumBase: 5000 } }),
            null,
        );
        const [row] = await db.query(`SELECT growth FROM rebate_agreement WHERE uuid = $1`, [uuid]);
        expect(row.growth).toEqual({ basePeriod: 'previous', minimumBase: 5000 });
        expect(await failure(agreements.saveDraft(ctx, growth({ growth: null }), null))).toContain(
            'GROWTH_TERMS_MISSING',
        );
        expect(
            await failure(agreements.saveDraft(ctx, growth({ goalAmount: 100 }), null)),
        ).toContain('GOAL_NOT_APPLICABLE');
        expect(
            await failure(
                agreements.saveDraft(
                    ctx,
                    growth({ goalPartnerCommitmentUuid: '77777777-7777-4777-8777-777777777777' }),
                    null,
                ),
            ),
        ).toContain('GOAL_NOT_APPLICABLE');
    });

    it('accrues nothing while the base is not known and shows no base figure', async () => {
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        await activate(uuid);
        setTurnover({ [Q1]: 130_000 });
        expect(await accrual.accrue(ctx, uuid, '2027-02-01')).toBe('unchanged');
        expect(await booked()).toEqual([]);
        expect(await baseRows()).toEqual([]);
        const year = new Date().getUTCFullYear();
        await db.query(`UPDATE rebate_agreement SET "periodFrom" = $1, "periodTo" = $2`, [
            `${year}-01-01`,
            `${year}-12-31`,
        ]);
        const read = new RebateReadService(createTestConnection(db), facts, growthBases);
        const progress = await read.progress(ctx, uuid);
        expect(progress?.growth).toEqual({ state: 'unknown', base: null, growthPercent: null });
        expect(progress?.factBase).toBe(100_000);
    });

    it('settles on the base fixed after the interval and stores it with its source', async () => {
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        await activate(uuid);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 100_000 });
        expect(await settle(uuid, '2027-03-31')).toEqual([]);
        expect(await baseRows()).toEqual([]);
        expect(await settle(uuid)).toHaveLength(1);
        const [settlement] = await settlementRows();
        expect(settlement.amount).toBe('5200');
        expect(settlement.figure).toMatchObject({
            base: 100_000,
            effective: 100_000,
            baseFrom: BASE_Q1,
            baseTo: '2026-03-31',
            basePeriod: 'year-before',
            source: 'sales-analytics',
        });
        expect(await baseRows()).toEqual([{ effective: '100000', from: BASE_Q1 }]);
    });

    it('keeps the fixed base when the data under it changes later, unless it is read again on request', async () => {
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        await activate(uuid);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 100_000 });
        await settle(uuid);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 50_000 });
        await settle(uuid, '2027-04-09');
        const basis = {
            uuid,
            partnerUuid: 'x',
            currency: 'RUB',
            growth: { basePeriod: 'year-before', minimumBase: null },
        };
        const kept = await growthBases.fix(ctx, basis as never, Q1, '2027-03-31', '2027-04-09');
        expect(kept?.effective).toBe(100_000);
        expect(await settlementRows()).toHaveLength(1);
        const read = await growthBases.reread(ctx, basis as never, Q1, '2027-03-31');
        expect(read?.effective).toBe(50_000);
    });

    it('pays nothing over a zero base, and takes the agreed minimum base instead when there is one', async () => {
        const none = await agreements.saveDraft(ctx, growth(), null);
        await activate(none);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 0 });
        expect(await settle(none)).toEqual([]);
        expect(await baseRows()).toEqual([{ effective: '0', from: BASE_Q1 }]);
        await db.query(`TRUNCATE rebate_growth_base`);
        await db.query(`UPDATE rebate_agreement SET growth = $2 WHERE uuid = $1`, [
            none,
            JSON.stringify({ basePeriod: 'year-before', minimumBase: 100_000 }),
        ]);
        expect(await settle(none, '2027-04-09')).toHaveLength(1);
        expect((await settlementRows())[0].amount).toBe('5200');
        expect(await baseRows()).toEqual([{ effective: '100000', from: BASE_Q1 }]);
    });

    it('waits for an unknown source and never creates a zero base', async () => {
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        await activate(uuid);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: null });
        expect(await settle(uuid)).toEqual([]);
        expect(await baseRows()).toEqual([]);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 100_000 });
        expect(await settle(uuid, '2027-04-09')).toHaveLength(1);
    });

    it('stays idempotent under parallel settlement runs: one settlement, one base, one read', async () => {
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        await activate(uuid);
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 100_000 });
        const runs = await Promise.all([settle(uuid), settle(uuid), settle(uuid)]);
        expect(runs.flat()).toHaveLength(1);
        expect(await settlementRows()).toHaveLength(1);
        expect(await baseRows()).toHaveLength(1);
        expect(turnoverReads.filter(from => from === BASE_Q1)).toHaveLength(1);
    });

    it('refuses to file growth beside a turnover rebate of the same goods and period', async () => {
        const turnover = await agreements.saveDraft(
            ctx,
            draft({
                templateUuid: TURNOVER_TEMPLATE,
                metric: 'turnover',
                assortment: null,
                scale: [{ threshold: 0, ratePercent: 1 }],
            }),
            null,
        );
        await activate(turnover);
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        expect(await failure(approvals.submit(ctx, uuid))).toContain('OVERLAP');
    });

    it('lets a client see the formula and no base number before it is fixed', async () => {
        const uuid = await agreements.saveDraft(ctx, growth(), null);
        await activate(uuid);
        await db.query(`UPDATE rebate_agreement SET "publishedToClient" = true`);
        const year = new Date().getUTCFullYear();
        await db.query(`UPDATE rebate_agreement SET "periodFrom" = $1, "periodTo" = $2`, [
            `${year}-01-01`,
            `${year}-12-31`,
        ]);
        const client = new RebateClientReadService(createTestConnection(db), facts, growthBases);
        const own = await client.progress({ activeUserId: 11 } as never, uuid);
        expect(own?.growth).toEqual({ state: 'unknown', base: null, growthPercent: null });
        expect(own).toMatchObject({ ratePercent: 0, amountIfEndedNow: 0 });
        const [listed] = await client.agreements({ activeUserId: 11 } as never);
        expect(listed).toMatchObject({ metric: 'growth', growth: { basePeriod: 'year-before' } });
    });
});
