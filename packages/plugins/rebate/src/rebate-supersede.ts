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

// A late approval moves the start; when nothing of the period would be left, the successor goes back to draft.
export async function noRoomForNotice(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<boolean> {
    const next = await successor(connection, ctx, uuid);
    return next !== null && earliestStart(today()) > next.periodTo;
}

// Call under the partner lock, after the successor became active.
export async function supersede(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
): Promise<void> {
    const next = await successor(connection, ctx, uuid);
    if (!next) return;
    const notice = earliestStart(today());
    const from = next.periodFrom < notice ? notice : next.periodFrom;
    await ctxQuery(
        connection,
        ctx,
        `UPDATE rebate_agreement SET "periodFrom" = $2, "updatedAt" = now() WHERE uuid = $1`,
        [uuid, from],
    );
    await ctxQuery(
        connection,
        ctx,
        `UPDATE rebate_agreement SET "periodTo" = $2::date - 1, "updatedAt" = now()
          WHERE uuid = $1 AND status IN ('active', 'suspended') AND "periodTo" >= $2`,
        [next.supersedesUuid, from],
    );
}
