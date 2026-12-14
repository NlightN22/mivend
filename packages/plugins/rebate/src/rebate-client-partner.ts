import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// The partner the signed-in customer's counterparty belongs to today; without one the client sees nothing.
export async function clientPartnerUuid(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<string | null> {
    if (!ctx.activeUserId) return null;
    const [row] = await ctxQuery<Array<{ uuid: string }>>(
        connection,
        ctx,
        `SELECT p.uuid FROM customer cu
           JOIN partner_counterparty pc ON pc."counterpartyId"::text = cu."customFieldsCounterpartyid"::text
            AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)
           JOIN partner p ON p.id = pc."partnerId"
          WHERE cu."userId" = $1 AND cu."deletedAt" IS NULL LIMIT 1`,
        [ctx.activeUserId],
    );
    return row?.uuid ?? null;
}
