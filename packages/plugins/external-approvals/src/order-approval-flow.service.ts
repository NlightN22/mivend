import { Injectable } from '@nestjs/common';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import { EventBus, HistoryService, Logger } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    ReservationFailureService,
    ReservationService,
    ReservationSettings,
    isExpectedReservationError,
} from '@mivend/plugin-reservation';

import { ApprovalCancelService, ORDER_CANCEL_REASON } from './approval-cancel.service';
import { MANAGER_OVERRIDE_APPROVAL_CODE, blocksExport } from './approval-state';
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
        private readonly history: HistoryService,
        private readonly cancel: ApprovalCancelService,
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

    async sweepManualHeld(ctx: RequestContext): Promise<number> {
        let overridden = 0;
        for (const id of await this.store.findManualHeld(ctx, SWEEP_LIMIT)) {
            try {
                if (await this.applyManagerOverride(ctx, id)) overridden += 1;
            } catch (error) {
                Logger.error(`Manager override of order ${id} failed: ${String(error)}`, loggerCtx);
            }
        }
        return overridden;
    }

    async applyManagerOverride(ctx: RequestContext, orderId: number): Promise<boolean> {
        const changed = await this.store.inLock(ctx, orderId, async tx => {
            const row = await this.store.read(tx, orderId);
            if (row?.approvalState !== 'NEEDS_MANAGER_DECISION') return false;
            const manual = await this.store.manualReservation(tx, orderId);
            if (!manual) return false;
            await this.store.write(
                tx,
                orderId,
                stateAfter(row.approvalState, 'manager-approved'),
                MANAGER_OVERRIDE_APPROVAL_CODE,
            );
            await this.store.recordOverride(tx, orderId, manual.administratorId);
            await this.history.createHistoryEntryForOrder(
                {
                    ctx: tx,
                    orderId,
                    type: HistoryEntryType.ORDER_NOTE,
                    data: {
                        note: `Approved by a manager without the external approval (administrator ${manual.administratorId ?? 'unknown'})`,
                    },
                },
                false,
            );
            return true;
        });
        if (changed) await this.eventBus.publish(new OrderApprovalOverriddenEvent(ctx, orderId));
        return changed;
    }

    async applyCancelled(ctx: RequestContext, orderId: number): Promise<boolean> {
        return this.store.inLock(ctx, orderId, async tx => {
            const row = await this.store.read(tx, orderId);
            if (!row) return false;
            await this.cancel.cancelOpen(tx, orderId, ORDER_CANCEL_REASON);
            if (!blocksExport(row.approvalState)) return false;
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
