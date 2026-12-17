import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from './ctx-query';

// Name recorded as the actor of an upload, approval or print; the login when the administrator has no name.
export async function administratorName(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<string> {
    if (!ctx.activeUserId) return 'unknown';
    const [row] = await ctxQuery<Array<{ name: string | null }>>(
        connection,
        ctx,
        `SELECT COALESCE(NULLIF(TRIM(CONCAT(a."firstName", ' ', a."lastName")), ''), u.identifier) AS name
           FROM administrator a JOIN "user" u ON u.id = a."userId" WHERE a."userId" = $1 LIMIT 1`,
        [ctx.activeUserId],
    );
    return row?.name ?? 'unknown';
}
