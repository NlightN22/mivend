import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { RebateBasis } from './rebate-basis';

export interface EarnedRebate {
    amount: number;
    factBase: number;
    ratePercent: number;
    volumeKg?: number | null;
    unweighedAmount?: number | null;
}

// What the slices booked from `since` up to the period end, with the figures of the last of them; earned money is never taken away.
export async function earnedByPeriodEnd(
    connection: TransactionalConnection,
    ctx: RequestContext,
    basis: RebateBasis,
    to: string,
    since: string,
): Promise<EarnedRebate | null> {
    const [row] = await ctxQuery<
        Array<{
            amount: string;
            factBase: string;
            ratePercent: string;
            volumeKg: number | null;
            unweighedAmount: number | null;
        }>
    >(
        connection,
        ctx,
        `SELECT SUM("amountAccrued") OVER ()::text AS amount, "factBase"::text AS "factBase", "ratePercent"::text AS "ratePercent", "volumeKg"::float8 AS "volumeKg", "unweighedAmount"::float8 AS "unweighedAmount"
           FROM rebate_accrual_slice WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 AND "sliceTo" <= $3::date AND "sliceTo" >= $4::date
          ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
        [basis.uuid, basis.version, to, since],
    );
    return row
        ? {
              amount: Number(row.amount),
              factBase: Number(row.factBase),
              ratePercent: Number(row.ratePercent),
              volumeKg: row.volumeKg,
              unweighedAmount: row.unweighedAmount,
          }
        : null;
}
