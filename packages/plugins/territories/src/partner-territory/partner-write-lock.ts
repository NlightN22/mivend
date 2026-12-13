import { RequestContext, TransactionalConnection } from '@vendure/core';
import { unlinkLockKey } from '@mivend/plugin-partners';
import { lockAggregates, withAggregateLock } from 'shared';

import { channelLockKey } from '../member-limits';

// The order every member writer, the backfill and the structure writers share: the partner locks in one hash-ordered
// statement, then the channel lock(s); structure also takes link locks after the partner ones.
export function withPartnerAndChannelLocks<T>(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerIds: readonly number[],
    channelId: number,
    work: (txCtx: RequestContext) => Promise<T>,
): Promise<T> {
    return connection.withTransaction(ctx, async tx => {
        await lockAggregates(connection, tx, [...new Set(partnerIds)].map(unlinkLockKey));
        return withAggregateLock(connection, tx, channelLockKey(channelId), work);
    });
}
