import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

export async function positionNames(
    connection: TransactionalConnection,
    ctx: RequestContext,
    positionIds: readonly number[],
): Promise<Map<number, string>> {
    if (positionIds.length === 0) return new Map();
    const unique = [...new Set(positionIds)];
    const rows = await ctxQueryBounded<{ id: number; name: string }>(
        connection,
        ctx,
        `SELECT "id", "name" FROM "staff_position" WHERE "id" = ANY($1::int[])`,
        [unique],
        unique.length,
    );
    return new Map(rows.map(r => [Number(r.id), r.name]));
}
