import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export interface ExpiryPass {
    cursor: string;
    passStartedAt: Date | null;
    passDeleted: number;
    nextPassAt: Date | null;
}

const NAME = 'tombstones';

// Callers hold the expiry advisory lock, so read and write need no row lock of their own.
export async function readExpiryPass(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<ExpiryPass> {
    await ctxQuery<unknown>(
        connection,
        ctx,
        `INSERT INTO integration_inbox_expiry_state (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [NAME],
    );
    const [row] = await ctxQuery<ExpiryPass[]>(
        connection,
        ctx,
        `SELECT cursor, "passStartedAt", "passDeleted", "nextPassAt" FROM integration_inbox_expiry_state WHERE name = $1 LIMIT 1`,
        [NAME],
    );
    return row;
}

export async function writeExpiryPass(
    connection: TransactionalConnection,
    ctx: RequestContext,
    pass: ExpiryPass,
): Promise<void> {
    await ctxQuery<unknown>(
        connection,
        ctx,
        `UPDATE integration_inbox_expiry_state
            SET cursor = $2, "passStartedAt" = $3, "passDeleted" = $4, "nextPassAt" = $5 WHERE name = $1`,
        [NAME, pass.cursor, pass.passStartedAt, pass.passDeleted, pass.nextPassAt],
    );
}
