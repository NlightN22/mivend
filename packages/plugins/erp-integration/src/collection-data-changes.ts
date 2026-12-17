import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

// The sweep reads product, variant, facet value and collection rows; the join tables carry no timestamp.
// Columns hold UTC wall-clock time, so the instant is converted rather than compared as a local-time string.
export const COLLECTION_DATA_CHANGED_SQL = `WITH since AS (SELECT $1::timestamptz AT TIME ZONE 'UTC' AS at)
SELECT (
    EXISTS (SELECT 1 FROM product, since WHERE "updatedAt" > since.at)
 OR EXISTS (SELECT 1 FROM product_variant, since WHERE "updatedAt" > since.at)
 OR EXISTS (SELECT 1 FROM facet_value, since WHERE "updatedAt" > since.at)
 OR EXISTS (SELECT 1 FROM collection, since WHERE "updatedAt" > since.at)
) AS changed`;

export async function collectionDataChangedSince(
    connection: Pick<TransactionalConnection, 'getRepository'>,
    ctx: RequestContext,
    since: Date,
): Promise<boolean> {
    const [row] = await ctxQuery<Array<{ changed: boolean }>>(
        connection,
        ctx,
        COLLECTION_DATA_CHANGED_SQL,
        [since.toISOString()],
    );
    return row.changed;
}
