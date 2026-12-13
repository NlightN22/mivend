import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import type { MemberSource } from './partner-territory-rules';

export const CANDIDATE_BATCH_CEILING = 100_000;

// A link valid on the run day: [validFrom, validTo) with the partner live.
const LIVE_LINK = `pc."validFrom" <= $1::date AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
    AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL`;

const NEXT_PARTNERS = `SELECT DISTINCT pc."partnerId" AS id
    FROM partner_counterparty pc
    JOIN partner p ON p.id = pc."partnerId"
    JOIN territory_member m ON m."counterpartyId" = pc."counterpartyId" AND m."validTo" IS NULL
    WHERE ${LIVE_LINK} AND pc."partnerId" > $2 ORDER BY pc."partnerId" LIMIT $3`;

const DERIVED = `SELECT pc."partnerId", pc."counterpartyId", pc."validFrom"::text AS "linkFrom",
        m."territoryId", m."channelId", m.kind, m."validFrom"::text AS "validFrom"
    FROM partner_counterparty pc
    JOIN partner p ON p.id = pc."partnerId"
    JOIN territory_member m ON m."counterpartyId" = pc."counterpartyId" AND m."validTo" IS NULL
    WHERE ${LIVE_LINK} AND pc."partnerId" = ANY($2::int[])`;

const WITHOUT_LINK = `SELECT count(*)::int AS n FROM partner p
    WHERE p.status = 'active' AND p."retiredIntoPartnerId" IS NULL AND NOT EXISTS (
        SELECT 1 FROM partner_counterparty pc
        WHERE pc."partnerId" = p.id AND pc."validFrom" <= $1::date
          AND (pc."validTo" IS NULL OR pc."validTo" > $1::date))`;

export async function nextPartnerIds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    day: string,
    after: number,
    limit: number,
): Promise<number[]> {
    const rows = await ctxQuery<Array<{ id: number }>>(connection, ctx, NEXT_PARTNERS, [
        day,
        after,
        limit,
    ]);
    return rows.map(row => Number(row.id));
}

export async function derivedMembers(
    connection: TransactionalConnection,
    ctx: RequestContext,
    day: string,
    partnerIds: number[],
): Promise<MemberSource[]> {
    const rows = await ctxQueryBounded<MemberSource>(
        connection,
        ctx,
        DERIVED,
        [day, partnerIds],
        CANDIDATE_BATCH_CEILING,
    );
    return rows.map(row => ({
        partnerId: Number(row.partnerId),
        counterpartyId: Number(row.counterpartyId),
        linkFrom: row.linkFrom,
        territoryId: Number(row.territoryId),
        channelId: Number(row.channelId),
        kind: row.kind,
        validFrom: row.validFrom,
    }));
}

export async function partnersWithoutLink(
    connection: TransactionalConnection,
    ctx: RequestContext,
    day: string,
): Promise<number> {
    const [row] = await ctxQuery<Array<{ n: number }>>(connection, ctx, WITHOUT_LINK, [day]);
    return Number(row.n);
}
