import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { MEMBER_BATCH_LIMIT } from './member-limits';
import type { TransferCounterparty } from './transfer-types';

// The counterparties on an open link of the partners on the day: what the approver is shown and what a move carries.
export async function counterpartiesBehind(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerIds: readonly number[],
    day: string,
): Promise<TransferCounterparty[]> {
    const rows = await ctxQueryBounded<TransferCounterparty>(
        connection,
        ctx,
        `SELECT c.id AS "counterpartyId", c."erpId", COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name
           FROM partner_counterparty pc JOIN counterparty c ON c.id = pc."counterpartyId"
          WHERE pc."partnerId" = ANY($1::int[]) AND pc."validFrom" <= $2::date
            AND (pc."validTo" IS NULL OR pc."validTo" > $2::date)
          ORDER BY c.id`,
        [[...partnerIds], day],
        MEMBER_BATCH_LIMIT * 20,
    );
    return rows.map(c => ({ ...c, counterpartyId: Number(c.counterpartyId) }));
}

export function sameCounterparties(
    a: readonly TransferCounterparty[],
    b: readonly TransferCounterparty[],
): boolean {
    return a.length === b.length && a.every((c, i) => c.counterpartyId === b[i].counterpartyId);
}
