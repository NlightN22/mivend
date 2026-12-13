import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import type { MemberSource } from './partner-territory-rules';

export const CANDIDATE_BATCH_CEILING = 100_000;
export const CANDIDATE_ROW_BUDGET = CANDIDATE_BATCH_CEILING / 2;

// A link valid on the run day: [validFrom, validTo) with the partner live.
const LIVE_LINK = `pc."validFrom" <= $1::date AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
    AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL`;

// Partners in id order with their row counts; the batch is cut once the rows would pass the budget (the first partner always stays).
const NEXT_PARTNERS = `WITH c AS (
        SELECT pc."partnerId" AS id, count(*)::int AS n
        FROM partner_counterparty pc
        JOIN partner p ON p.id = pc."partnerId"
        JOIN territory_member m ON m."counterpartyId" = pc."counterpartyId" AND m."validTo" IS NULL
        WHERE ${LIVE_LINK} AND pc."partnerId" > $2
        GROUP BY pc."partnerId" ORDER BY pc."partnerId" LIMIT $3
    ), r AS (SELECT id, n, sum(n) OVER (ORDER BY id)::int AS running FROM c)
    SELECT id, (SELECT count(*)::int FROM c) AS fetched FROM r
    WHERE running <= $4 OR running - n = 0 ORDER BY id`;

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
    rowBudget: number,
): Promise<{ ids: number[]; exhausted: boolean }> {
    const rows = await ctxQueryBounded<{ id: number; fetched: number }>(
        connection,
        ctx,
        NEXT_PARTNERS,
        [day, after, limit, rowBudget],
        limit,
    );
    const fetched = rows.length ? Number(rows[0].fetched) : 0;
    return {
        ids: rows.map(row => Number(row.id)),
        exhausted: fetched < limit && rows.length === fetched,
    };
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
