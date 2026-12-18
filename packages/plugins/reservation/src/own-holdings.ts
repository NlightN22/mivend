import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In, IsNull, Not } from 'typeorm';

import { Reservation } from './entities/reservation.entity';

export interface OwnHoldings {
    held: Map<string, number>;
    // Lines with an active reservation or a current ERP hand-over; a soft hold alone is not one.
    reserved: Set<string>;
}

// The order's own hold (soft included, free stock excludes it) or its current ERP hand-over, per line.
export async function ownHoldings(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<OwnHoldings> {
    const rows = await findBounded(connection.getRepository(ctx, Reservation), {
        where: [
            { orderId: String(orderId), status: In(['active', 'soft']) },
            { orderId: String(orderId), erpHandedOverAt: Not(IsNull()) },
        ],
    });
    const holding = (r: Reservation): boolean => r.status === 'active' || r.status === 'soft';
    const current = new Map<string, number>();
    for (const r of rows)
        current.set(
            r.orderLineId,
            Math.max(current.get(r.orderLineId) ?? 0, r.reservationGeneration),
        );
    const held = new Map<string, number>();
    const reserved = new Set<string>();
    for (const r of rows) {
        // A hand-over from an earlier cycle (cancelled, then re-reserved) is not part of this one.
        if (!holding(r) && r.reservationGeneration !== current.get(r.orderLineId)) continue;
        if (r.status !== 'soft') reserved.add(r.orderLineId);
        held.set(r.orderLineId, (held.get(r.orderLineId) ?? 0) + r.quantity);
    }
    return { held, reserved };
}
