import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export async function administratorIdOf(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<number | null> {
    if (!ctx.activeUserId) return null;
    const [row] = await ctxQuery<Array<{ id: number }>>(
        connection,
        ctx,
        `SELECT id FROM administrator WHERE "userId" = $1 LIMIT 1`,
        [ctx.activeUserId],
    );
    return row?.id ?? null;
}

export async function administratorNamesById(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ids: number[],
): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = await ctxQuery<Array<{ id: number; firstName: string; lastName: string }>>(
        connection,
        ctx,
        `SELECT id, "firstName", "lastName" FROM administrator WHERE id = ANY($1::int[])`,
        [[...new Set(ids)]],
    );
    return new Map(rows.map(r => [r.id, `${r.firstName} ${r.lastName}`.trim()]));
}
