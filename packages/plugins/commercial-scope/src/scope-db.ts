import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { QUERY_TIMEOUT_MS } from './types';

export type Connection = Pick<TransactionalConnection, 'getRepository' | 'withTransaction'>;

// A runaway read fails with a statement timeout; a good run restores the caller's setting.
export function withStatementTimeout<T>(
    connection: Connection,
    ctx: RequestContext,
    work: (txCtx: RequestContext) => Promise<T>,
): Promise<T> {
    return connection.withTransaction(ctx, async txCtx => {
        const setting = (value: string): Promise<unknown> =>
            ctxQuery(connection, txCtx, "select set_config('statement_timeout', $1, true)", [
                value,
            ]);
        const [{ previous }] = await ctxQuery<Array<{ previous: string }>>(
            connection,
            txCtx,
            "select current_setting('statement_timeout') as previous",
        );
        await setting(`${QUERY_TIMEOUT_MS}ms`);
        const result = await work(txCtx);
        await setting(previous);
        return result;
    });
}
