import { ID, RequestContext, TransactionalConnection } from '@vendure/core';

import { Reservation } from './entities/reservation.entity';

// Conditional UPDATE: a concurrent flip of the same rows is a no-op for the loser. Callers hold the order lock.
export async function releaseSoftRows(
    connection: TransactionalConnection,
    txCtx: RequestContext,
    orderId: ID,
): Promise<number> {
    const result = await connection
        .getRepository(txCtx, Reservation)
        .createQueryBuilder()
        .update()
        .set({ status: 'released', releasedAt: new Date() })
        .where('orderId = :orderId AND status = :status', {
            orderId: String(orderId),
            status: 'soft',
        })
        .execute();
    return result.affected ?? 0;
}
