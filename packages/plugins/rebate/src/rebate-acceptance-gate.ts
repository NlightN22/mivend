import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { RebateRef } from './rebate-basis';

// Who accepted the current terms version of one program, read once for a whole run; acceptances are write-once, so a
// stale copy can only skip a participant until the next run.
export interface AcceptanceGate {
    missing(partnerUuid: string): boolean;
}

export async function loadAcceptanceGate(
    connection: TransactionalConnection,
    ctx: RequestContext,
    programUuid: string,
): Promise<AcceptanceGate> {
    const [row] = await ctxQuery<Array<{ requires: boolean; accepted: string[] }>>(
        connection,
        ctx,
        `SELECT bool_or(p."requiresAcceptance") AS requires,
                COALESCE(array_agg(a."partnerUuid"::text) FILTER (WHERE a.id IS NOT NULL), '{}') AS accepted
           FROM rebate_program p
           LEFT JOIN rebate_program_acceptance a ON a."programUuid" = p.uuid AND a."termsVersion" = p.version
          WHERE p.uuid = $1 GROUP BY p.uuid LIMIT 1`,
        [programUuid],
    );
    const accepted = new Set(row?.accepted ?? []);
    const requires = row?.requires ?? false;
    return { missing: partnerUuid => requires && !accepted.has(partnerUuid) };
}

// The preloaded gate of the run when it has one, else the single query.
export async function acceptanceMissing(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ref: RebateRef,
    partnerUuid: string,
): Promise<boolean> {
    if (ref.kind !== 'participation') return false;
    return ref.gate ? ref.gate.missing(partnerUuid) : termsNotAccepted(connection, ctx, ref.uuid);
}

// True when the program asks for acceptance and the partner has not accepted its current terms version.
export async function termsNotAccepted(
    connection: TransactionalConnection,
    ctx: RequestContext,
    participationUuid: string,
): Promise<boolean> {
    const [row] = await ctxQuery<Array<{ missing: boolean }>>(
        connection,
        ctx,
        `SELECT p."requiresAcceptance" AND NOT EXISTS (
                    SELECT 1 FROM rebate_program_acceptance a
                     WHERE a."programUuid" = p.uuid AND a."partnerUuid" = x."partnerUuid" AND a."termsVersion" = p.version
                ) AS missing
           FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
          WHERE x.uuid = $1 LIMIT 1`,
        [participationUuid],
    );
    return row?.missing ?? false;
}
