import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { RebatePaymentPort } from './rebate-payment-port';
import { RebateReviewError } from './rebate-review-error';

// Unknown debt holds as well: a bonus is never paid over a debt nobody could read.
export async function settlementHeldByDebt(
    connection: TransactionalConnection,
    ctx: RequestContext,
    payments: RebatePaymentPort | undefined,
    settlementUuid: string,
): Promise<boolean> {
    if (!payments?.available) return false;
    const [row] = await ctxQuery<Array<{ partnerUuid: string; currency: string }>>(
        connection,
        ctx,
        `SELECT COALESCE(a."partnerUuid", x."partnerUuid") AS "partnerUuid", COALESCE(a.currency, p.currency) AS currency
           FROM rebate_settlement s
           LEFT JOIN rebate_agreement a ON s."programUuid" IS NULL AND a.uuid = s."agreementUuid"
           LEFT JOIN rebate_program_participation x ON s."programUuid" IS NOT NULL AND x.uuid = s."agreementUuid"
           LEFT JOIN rebate_program p ON p.uuid = s."programUuid"
          WHERE s.uuid = $1 LIMIT 1`,
        [settlementUuid],
    );
    if (!row) return false;
    const overdue = await payments.overdueDebt(ctx, row.partnerUuid, row.currency);
    return overdue === null || overdue > 0;
}

export async function assertNoOverdueDebt(
    connection: TransactionalConnection,
    ctx: RequestContext,
    payments: RebatePaymentPort | undefined,
    settlementUuid: string,
): Promise<void> {
    if (await settlementHeldByDebt(connection, ctx, payments, settlementUuid)) {
        throw new RebateReviewError('OVERDUE_DEBT');
    }
}
