import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { assortmentCounts } from './rebate-assortment';
import type { RebateBasis } from './rebate-basis';
import type { RebateMeasure } from './rebate-measure';
import type { OverlapShare } from './overlap/rebate-overlap-share.service';
import { accrualDelta } from './rebate-scale';

export type OverlapAdjust = (cumulative: number, base: number) => Promise<OverlapShare | 'unknown'>;

export type AccrualOutcome =
    | 'accrued'
    | 'reversed'
    | 'unchanged'
    | 'unknown'
    | 'skipped'
    | 'terms-not-accepted';

export interface AccrualWindow {
    from: string;
    // Null: the latest window, which also holds whatever was booked after it.
    to: string | null;
}

async function bookedIn(
    connection: TransactionalConnection,
    ctx: RequestContext,
    basis: RebateBasis,
    window: AccrualWindow,
): Promise<{ lastSliceTo: string | null; accrued: number; earlier: number }> {
    const [row] = await ctxQuery<Array<{ last: string | null; accrued: string; earlier: string }>>(
        connection,
        ctx,
        `SELECT MAX("sliceTo") FILTER (WHERE "sliceTo" >= $3::date AND ($4::date IS NULL OR "sliceTo" <= $4::date))::text AS last,
                COALESCE(SUM("amountAccrued") FILTER (WHERE "sliceTo" >= $3::date AND ($4::date IS NULL OR "sliceTo" <= $4::date)), 0)::text AS accrued,
                COALESCE(SUM("amountAccrued") FILTER (WHERE "sliceTo" < $3::date), 0)::text AS earlier
           FROM rebate_accrual_slice WHERE "agreementUuid" = $1 AND "agreementVersion" = $2`,
        [basis.uuid, basis.version, window.from, window.to],
    );
    return { lastSliceTo: row.last, accrued: Number(row.accrued), earlier: Number(row.earlier) };
}

// Books the difference between what the window's fact pays and what is already booked for it.
export async function bookWindow(
    connection: TransactionalConnection,
    ctx: RequestContext,
    basis: RebateBasis,
    window: AccrualWindow,
    to: string,
    fact: RebateMeasure,
    adjust?: OverlapAdjust,
): Promise<AccrualOutcome> {
    const booked = await bookedIn(connection, ctx, basis, window);
    if (booked.lastSliceTo && booked.lastSliceTo > to) return 'skipped';
    const limit = basis.limit === null ? null : Math.max(basis.limit - booked.earlier, 0);
    const result = accrualDelta(fact.scale, fact.amount, booked.accrued, limit, basis.scaleMethod);
    const shared = adjust ? await adjust(result.cumulative, fact.amount) : null;
    if (shared === 'unknown') return 'unknown';
    const delta = shared ? shared.cumulative - booked.accrued : result.delta;
    if (delta === 0) return 'unchanged';
    const kind = delta > 0 ? 'accrual' : 'reversal';
    const from = booked.lastSliceTo ?? window.from;
    const [origin] =
        kind === 'reversal'
            ? await ctxQuery<Array<{ uuid: string }>>(
                  connection,
                  ctx,
                  `SELECT uuid FROM rebate_accrual_slice WHERE "agreementUuid" = $1 AND "agreementVersion" = $2
                        AND kind = 'accrual' ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
                  [basis.uuid, basis.version],
              )
            : [];
    const inserted = await ctxQuery<Array<{ uuid: string }>>(
        connection,
        ctx,
        `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind,
                "correctsSliceUuid", "factBase", "ratePercent", "amountAccrued", "factDataDate", "programUuid", assortment, "volumeKg", "unweighedAmount")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind) DO NOTHING
         RETURNING uuid`,
        [
            basis.uuid,
            basis.version,
            from,
            to,
            kind,
            origin?.uuid ?? null,
            fact.amount,
            result.ratePercent,
            delta,
            fact.dataDate,
            basis.programUuid,
            assortmentCounts(fact.assortment),
            fact.volumeKg,
            fact.unweighedAmount,
        ],
    );
    if (inserted.length === 0) return 'unchanged';
    if (shared?.trace) {
        await ctxQuery(
            connection,
            ctx,
            `UPDATE rebate_accrual_slice SET "overlapTrace" = $2 WHERE uuid = $1`,
            [inserted[0].uuid, JSON.stringify(shared.trace)],
        );
    }
    return kind === 'accrual' ? 'accrued' : 'reversed';
}
