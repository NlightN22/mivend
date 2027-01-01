import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

const NAME_CEILING = 500;

export async function administratorNames(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ids: ReadonlyArray<string | null>,
): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id && /^\d+$/.test(id)))];
    if (unique.length === 0) return new Map();
    const rows = await ctxQueryBounded<{ id: string; name: string }>(
        connection,
        ctx,
        `SELECT "id"::text AS id, TRIM(CONCAT("firstName", ' ', "lastName")) AS name
         FROM "administrator" WHERE "id" = ANY($1::int[])`,
        [unique],
        NAME_CEILING,
    );
    return new Map(rows.map(r => [r.id, r.name]));
}
