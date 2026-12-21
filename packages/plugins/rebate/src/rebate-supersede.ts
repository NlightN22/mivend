import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { earliestStart } from './rebate-notice';

interface Successor {
    supersedesUuid: string;
    periodFrom: string;
    periodTo: string;
}

const today = (): string => new Date().toISOString().slice(0, 10);

async function successor(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<Successor | null> {
    const [row] = await ctxQuery<Successor[]>(
        connection,
        ctx,
        `SELECT "supersedesUuid", "periodFrom"::text AS "periodFrom", "periodTo"::text AS "periodTo"
           FROM rebate_agreement WHERE uuid = $1 AND "supersedesUuid" IS NOT NULL LIMIT 1`,
        [uuid],
    );
    return row ?? null;
}

export async function supersededBy(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<string | null> {
    return (await successor(connection, ctx, uuid))?.supersedesUuid ?? null;
}

export async function startsTooSoon(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<boolean> {
    const next = await successor(connection, ctx, uuid);
    return next !== null && next.periodFrom < earliestStart(today());
}

// A successor replaces its own predecessor only: same partner and currency, starting after it began.
export async function replacesAnother(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<boolean> {
    const rows = await ctxQuery<unknown[]>(
        connection,
        ctx,
        `SELECT 1 FROM rebate_agreement a JOIN rebate_agreement p ON p.uuid = a."supersedesUuid"
          WHERE a.uuid = $1 AND (a."partnerUuid" <> p."partnerUuid" OR a.currency <> p.currency
             OR a."periodFrom" <= p."periodFrom") LIMIT 1`,
        [uuid],
    );
    return rows.length > 0;
}

// Call under the partner lock, after the successor became active; its start is the signed one.
export async function supersede(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<void> {
    const next = await successor(connection, ctx, uuid);
    if (!next) return;
    await ctxQuery(
        connection,
        ctx,
        `UPDATE rebate_agreement SET "periodTo" = $2::date - 1, "updatedAt" = now()
          WHERE uuid = $1 AND status IN ('active', 'suspended') AND "periodTo" >= $2`,
        [next.supersedesUuid, next.periodFrom],
    );
}
