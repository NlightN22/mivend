import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import type { ApprovalState } from './approval-state';
import { OVER_LIMIT_PLACEMENT_SQL } from './credit-facts.service';
import { writeOrderApprovalState } from './order-approval-state';

export interface OrderFlowRow {
    state: string;
    approvalState: ApprovalState;
    reservationState: string;
    overLimitPlaced: boolean;
}

export interface OrderFlowStore {
    read(ctx: RequestContext, orderId: number): Promise<OrderFlowRow | null>;
    hasManualReservation(ctx: RequestContext, orderId: number): Promise<boolean>;
    inLock<T>(
        ctx: RequestContext,
        orderId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T>;
    write(
        ctx: RequestContext,
        orderId: number,
        state: ApprovalState,
        reason: string | null,
    ): Promise<void>;
    findApprovedHeld(ctx: RequestContext, limit: number): Promise<number[]>;
}

@Injectable()
export class SqlOrderFlowStore implements OrderFlowStore {
    constructor(private readonly connection: TransactionalConnection) {}

    async read(ctx: RequestContext, orderId: number): Promise<OrderFlowRow | null> {
        const [row] = await ctxQuery<OrderFlowRow[]>(
            this.connection,
            ctx,
            `SELECT o.state, o."customFieldsApprovalstate" AS "approvalState",
                    o."customFieldsReservationstate" AS "reservationState",
                    COALESCE(${OVER_LIMIT_PLACEMENT_SQL}, false) AS "overLimitPlaced"
               FROM "order" o WHERE o.id = $1`,
            [orderId],
        );
        return row ?? null;
    }

    async hasManualReservation(ctx: RequestContext, orderId: number): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM reservation WHERE "orderId" = $1 AND status = 'active'
                AND "creationMethod" = 'manual' LIMIT 1`,
            [String(orderId)],
        );
        return rows.length > 0;
    }

    inLock<T>(
        ctx: RequestContext,
        orderId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `order-approval:${orderId}`, work);
    }

    write(
        ctx: RequestContext,
        orderId: number,
        state: ApprovalState,
        reason: string | null,
    ): Promise<void> {
        return writeOrderApprovalState(this.connection, ctx, orderId, state, reason);
    }

    async findApprovedHeld(ctx: RequestContext, limit: number): Promise<number[]> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o."customFieldsApprovalstate" = 'APPROVED' AND o.state <> 'Cancelled'
                AND o."customFieldsReservationstate" = 'AWAITING_CONFIRMATION'
                AND NOT EXISTS (SELECT 1 FROM reservation r
                                 WHERE r."orderId" = o.id::text AND r.status = 'active')
              ORDER BY o."updatedAt" ASC LIMIT ${Math.floor(limit)}`,
        );
        return rows.map(r => r.id);
    }
}
