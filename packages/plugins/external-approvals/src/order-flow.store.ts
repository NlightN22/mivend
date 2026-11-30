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

export interface ManualReservation {
    administratorId: string | null;
}

export interface OrderFlowStore {
    read(ctx: RequestContext, orderId: number): Promise<OrderFlowRow | null>;
    manualReservation(ctx: RequestContext, orderId: number): Promise<ManualReservation | null>;
    recordOverride(
        ctx: RequestContext,
        orderId: number,
        administratorId: string | null,
    ): Promise<void>;
    findManualHeld(ctx: RequestContext, limit: number): Promise<number[]>;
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
        detail?: string | null,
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

    async manualReservation(
        ctx: RequestContext,
        orderId: number,
    ): Promise<ManualReservation | null> {
        const [row] = await ctxQuery<Array<{ administratorId: string | null }>>(
            this.connection,
            ctx,
            `SELECT "confirmedByAdministratorId" AS "administratorId" FROM reservation
              WHERE "orderId" = $1 AND status = 'active' AND "creationMethod" = 'manual'
              ORDER BY ("confirmedByAdministratorId" IS NULL), id LIMIT 1`,
            [String(orderId)],
        );
        return row ?? null;
    }

    // Completes the latest request of each approval type; also stops the sender and keeps the request out of the waiting and failed counts.
    async recordOverride(
        ctx: RequestContext,
        orderId: number,
        administratorId: string | null,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_approval_request
                SET status = 'completed', outcome = 'manager-approved', "outcomeReason" = $2,
                    "nextRetryAt" = NULL, "completedAt" = now(), "updatedAt" = now()
              WHERE id IN (SELECT DISTINCT ON ("approvalType") id FROM external_approval_request
                            WHERE "orderId" = $1 ORDER BY "approvalType", version DESC)`,
            [orderId, `administrator ${administratorId ?? 'unknown'}`],
        );
    }

    async findManualHeld(ctx: RequestContext, limit: number): Promise<number[]> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o."customFieldsApprovalstate" = 'NEEDS_MANAGER_DECISION' AND o.state <> 'Cancelled'
                AND EXISTS (SELECT 1 FROM reservation r WHERE r."orderId" = o.id::text
                             AND r.status = 'active' AND r."creationMethod" = 'manual')
              ORDER BY o."updatedAt" ASC LIMIT ${Math.floor(limit)}`,
        );
        return rows.map(r => r.id);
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
        detail: string | null = null,
    ): Promise<void> {
        return writeOrderApprovalState(this.connection, ctx, orderId, state, reason, detail);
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
