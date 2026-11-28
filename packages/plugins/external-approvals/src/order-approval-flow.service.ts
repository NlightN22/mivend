import { Injectable } from '@nestjs/common';
import { EventBus, Logger } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    ReservationFailureService,
    ReservationService,
    ReservationSettings,
    isExpectedReservationError,
} from '@mivend/plugin-reservation';

import { blocksExport } from './approval-state';
import { OrderApprovalOverriddenEvent } from './order-approval-overridden.event';
import { stateAfter } from './order-approval-state';
import { SqlOrderFlowStore } from './order-flow.store';
import type { OrderFlowStore } from './order-flow.store';
import { loggerCtx } from './types';

export interface ReserveForApproval {
    reserve(ctx: RequestContext, orderId: number): Promise<unknown>;
    recordFailure(ctx: RequestContext, orderId: number, error: unknown): Promise<void>;
}

export type ReleaseOutcome = 'released' | 'skipped' | 'failed';
const SWEEP_LIMIT = 50;

@Injectable()
export class SqlReserveForApproval implements ReserveForApproval {
    constructor(
        private readonly reservations: ReservationService,
        private readonly failures: ReservationFailureService,
        private readonly settings: ReservationSettings,
    ) {}

    reserve(ctx: RequestContext, orderId: number): Promise<unknown> {
        return this.reservations.reserveOrder(
            ctx,
            orderId,
            this.settings.defaultReservationDays(),
            'external-approval',
        );
    }

    recordFailure(ctx: RequestContext, orderId: number, error: unknown): Promise<void> {
        return this.failures.record(ctx, orderId, error);
    }
}

// Every step reads the stored order state, never the event that triggered it, so a lost or duplicated event is harmless.
@Injectable()
export class OrderApprovalFlowService {
    constructor(
        private readonly store: SqlOrderFlowStore,
        private readonly reserver: SqlReserveForApproval,
        private readonly eventBus: EventBus,
    ) {}

    async release(ctx: RequestContext, orderId: number): Promise<ReleaseOutcome> {
        return releaseApproved(this.store, this.reserver, ctx, orderId);
    }

    async sweepApprovedHeld(ctx: RequestContext): Promise<number> {
        let released = 0;
        for (const id of await this.store.findApprovedHeld(ctx, SWEEP_LIMIT)) {
            try {
                if ((await this.release(ctx, id)) === 'released') released += 1;
            } catch (error) {
                Logger.error(`Release of approved order ${id} failed: ${String(error)}`, loggerCtx);
            }
        }
        return released;
    }

    async applyManagerOverride(ctx: RequestContext, orderId: number): Promise<boolean> {
        const changed = await this.store.inLock(ctx, orderId, async tx => {
            const row = await this.store.read(tx, orderId);
            if (row?.approvalState !== 'NEEDS_MANAGER_DECISION') return false;
            if (!(await this.store.hasManualReservation(tx, orderId))) return false;
            await this.store.write(
                tx,
                orderId,
                stateAfter(row.approvalState, 'manager-approved'),
                null,
            );
            return true;
        });
        if (changed) await this.eventBus.publish(new OrderApprovalOverriddenEvent(ctx, orderId));
        return changed;
    }

    async applyCancelled(ctx: RequestContext, orderId: number): Promise<boolean> {
        return this.store.inLock(ctx, orderId, async tx => {
            const row = await this.store.read(tx, orderId);
            if (!row || !blocksExport(row.approvalState)) return false;
            await this.store.write(
                tx,
                orderId,
                stateAfter(row.approvalState, 'order-cancelled'),
                null,
            );
            return true;
        });
    }
}

export async function releaseApproved(
    store: OrderFlowStore,
    reserver: ReserveForApproval,
    ctx: RequestContext,
    orderId: number,
): Promise<ReleaseOutcome> {
    const row = await store.read(ctx, orderId);
    if (!row || row.approvalState !== 'APPROVED' || row.state === 'Cancelled') return 'skipped';
    if (row.reservationState === 'RESERVED') return 'skipped';
    try {
        await reserver.reserve(ctx, orderId);
        return 'released';
    } catch (error) {
        if (!isExpectedReservationError(error)) throw error;
        Logger.warn(`Approved order ${orderId} could not be reserved: ${String(error)}`, loggerCtx);
        await reserver.recordFailure(ctx, orderId, error);
        return 'failed';
    }
}
