import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { ORDER_MANAGER_JOIN } from './order-manager.service';

export interface DueReserve {
    id: number;
    orderCode: string;
    endsAt: Date;
    managerId: string | null;
    managerErpId: string | null;
}

export interface DueWindow {
    kind: 'ending' | 'overdue';
    endsAfter: Date | null;
    endsUntil: Date;
    afterId: number;
    limit: number;
}

// Active reserves not yet announced for this end date; shipped orders and open extension requests are skipped.
// Locks the rows, so a release or an extension cannot move them while they are recorded.
export function readDueReserves(
    connection: TransactionalConnection,
    ctx: RequestContext,
    window: DueWindow,
): Promise<DueReserve[]> {
    // An ending reminder has one recipient; without a manager the row waits to get one.
    const recipient =
        window.kind === 'ending'
            ? 'a.id IS NOT NULL'
            : `COALESCE(a."customFieldsErpid", c."managerErpId") IS NOT NULL`;
    // unbounded-ok: one keyset batch, the SQL ends in LIMIT $5 before the row lock
    return ctxQuery<DueReserve[]>(
        connection,
        ctx,
        `SELECT r.id, o.code AS "orderCode", r."expiresAt" AS "endsAt", a.id::text AS "managerId",
                COALESCE(a."customFieldsErpid", c."managerErpId") AS "managerErpId"
           FROM reservation r
           JOIN "order" o ON o.id::text = r."orderId" ${ORDER_MANAGER_JOIN}
          WHERE r.status = 'active' AND r.id > $1
            AND r."expiresAt" <= $2 AND ($3::timestamp IS NULL OR r."expiresAt" > $3::timestamp)
            AND ${recipient}
            AND o.state NOT IN ('Shipped', 'PartiallyShipped', 'Delivered', 'PartiallyDelivered')
            AND COALESCE(o."customFieldsLatestfulfillmentstate", '') NOT IN ('Shipped', 'Delivered')
            AND NOT EXISTS (SELECT 1 FROM order_status_reference s
                             WHERE s.code = o."customFieldsErpstatus" AND s.shipped AND NOT s."isDeleted")
            AND NOT EXISTS (SELECT 1 FROM reservation_term_request t
                             WHERE t."orderId" = r."orderId" AND t.kind = 'extend' AND t.status = 'submitted')
            AND NOT EXISTS (SELECT 1 FROM reservation_reminder m
                             WHERE m."reservationId" = r.id::text AND m.kind = $4 AND m."endsAt" = r."expiresAt")
          ORDER BY r.id LIMIT $5
          FOR UPDATE OF r SKIP LOCKED`,
        [window.afterId, window.endsUntil, window.endsAfter, window.kind, window.limit],
    );
}
