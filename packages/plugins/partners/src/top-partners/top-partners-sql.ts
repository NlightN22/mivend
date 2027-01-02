import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

export interface CurrentLink {
    partnerId: number;
    erpId: string;
}

export const LINK_CEILING = 50_000;

// The counterparty-to-partner links in force today; a counterparty without an ERP id has no sales to count.
export function currentLinks(
    connection: Pick<TransactionalConnection, 'getRepository'>,
    ctx: RequestContext,
    partnerIds: readonly number[],
): Promise<CurrentLink[]> {
    return ctxQueryBounded<CurrentLink>(
        connection,
        ctx,
        `SELECT pc."partnerId", c."erpId"
         FROM "partner_counterparty" pc
         JOIN "counterparty" c ON c."id" = pc."counterpartyId"
         WHERE pc."partnerId" = ANY($1::int[])
           AND pc."validFrom" <= CURRENT_DATE AND (pc."validTo" IS NULL OR pc."validTo" > CURRENT_DATE)
           AND c."erpId" IS NOT NULL AND c."erpId" <> ''
         ORDER BY pc."partnerId", c."erpId"`,
        [partnerIds],
        LINK_CEILING,
    );
}
