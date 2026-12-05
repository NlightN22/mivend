import { Injectable, Logger } from '@nestjs/common';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import {
    EventBus,
    HistoryService,
    Order,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { findBounded, withAggregateLock, withSavepoint } from 'shared';

import { ReservationTermRequest } from '../entities/reservation-term-request.entity';
import { Reservation } from '../entities/reservation.entity';
import { ReservationFailureService } from '../reservation-failure.service';
import { isExpectedReservationError } from '../reservation-failure';
import { OrderNotEligibleError } from '../reservation-errors';
import { ReservationService } from '../reservation.service';
import { stampStaffConfirmation } from '../reservation-staff-confirm';
import { OrderStaffConfirmedEvent } from '../reservation.events';
import { releaseSoftRows } from '../soft-reservation';
import { loggerCtx } from '../types';
import { confirmTerm, localDate } from './reservation-term-dates';
import { firstReservedAt } from './reservation-term-plan';
import type {
    ReservationTermApplyOutcome,
    ReservationTermFailureCode,
} from './reservation-term.types';

export interface ReservationTermDecision {
    requestId: number;
    version: number;
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled' | 'failed';
    comment: string | null;
    failureCode?: ReservationTermFailureCode | null;
    approvalId?: string | null;
}

export type ReservationTermDecisionResult = { applied: true } | { applied: false; reason: string };

const MAX_REASON = 1000;

// The one place an approved term reaches the reservation; everything happens under the reserve-order lock.
@Injectable()
export class ReservationTermApplyService {
    constructor(
        private connection: TransactionalConnection,
        private eventBus: EventBus,
        private history: HistoryService,
        private reservations: ReservationService,
        private failures: ReservationFailureService,
    ) {}

    async withRequestLock<T>(
        ctx: RequestContext,
        requestId: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        const { orderId } = await this.connection
            .getRepository(ctx, ReservationTermRequest)
            .findOneOrFail({ where: { id: requestId } });
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, work);
    }

    // A decision is taken once: only a submitted document of the same version moves.
    applyDecision(
        ctx: RequestContext,
        input: ReservationTermDecision,
    ): Promise<ReservationTermDecisionResult> {
        return this.withRequestLock(ctx, input.requestId, async txCtx => {
            const repo = this.connection.getRepository(txCtx, ReservationTermRequest);
            const row = await repo.findOneOrFail({ where: { id: input.requestId } });
            if (row.status !== 'submitted') {
                return { applied: false, reason: `The request is already ${row.status}` };
            }
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            row.status = input.outcome;
            row.decidedAt = new Date();
            row.approvalId = input.approvalId ?? row.approvalId;
            row.statusReason = input.comment?.slice(0, MAX_REASON) ?? null;
            row.failureCode = input.failureCode ?? null;
            if (input.outcome === 'approved') {
                const result = await this.apply(txCtx, row);
                row.applyOutcome = result.outcome;
                row.statusReason = result.detail ?? row.statusReason;
                await this.history.createHistoryEntryForOrder(
                    {
                        ctx: txCtx,
                        orderId: row.orderId,
                        type: HistoryEntryType.ORDER_NOTE,
                        data: {
                            note: `Reservation term request ${row.number} approved: ${result.outcome}`,
                        },
                    },
                    false,
                );
            }
            await repo.save(row);
            if (row.kind === 'confirm') await this.dropHold(txCtx, row.orderId);
            return { applied: true };
        });
    }

    // The hold of an order that meanwhile waits for another approval belongs to that approval.
    private async dropHold(ctx: RequestContext, orderId: string): Promise<void> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        const fields = order?.customFields as { approvalState?: string } | undefined;
        if (fields?.approvalState === 'AWAITING_APPROVAL') return;
        await releaseSoftRows(this.connection, ctx, orderId);
    }

    private async apply(
        ctx: RequestContext,
        row: ReservationTermRequest,
    ): Promise<{ outcome: ReservationTermApplyOutcome; detail?: string }> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: row.orderId } });
        if (!order || order.state === 'Cancelled') return { outcome: 'order-cancelled' };
        if (row.kind === 'extend') {
            if (row.targetExpiresAt!.getTime() <= Date.now()) return { outcome: 'date-passed' };
            return { outcome: await this.lengthen(ctx, row.orderId, row.targetExpiresAt!) };
        }
        const first = await firstReservedAt(this.connection, ctx, row.orderId);
        const { days, end } = confirmTerm(row, first, new Date());
        const active = await this.activeRows(ctx, row.orderId);
        if (active.length > 0) {
            // Reserved automatically while the request waited: the approved term only ever lengthens it.
            await this.confirmByRequester(ctx, row);
            await this.lengthen(ctx, row.orderId, end);
            return { outcome: 'applied' };
        }
        if (days < 1) return { outcome: 'date-passed' };
        try {
            const reserved = await withSavepoint(this.connection, ctx, () =>
                this.reservations.reserveOrder(
                    ctx,
                    row.orderId,
                    days,
                    'manual',
                    row.requestedByAdministratorId,
                ),
            );
            return { outcome: reserved.length > 0 ? 'applied' : 'no-active-reservation' };
        } catch (error) {
            // A business refusal is recorded on the document; anything else rolls back and is redelivered.
            if (!(error instanceof OrderNotEligibleError) && !isExpectedReservationError(error)) {
                throw error;
            }
            const failure = await this.failures.describe(ctx, error);
            await this.failures.record(ctx, row.orderId, error);
            Logger.warn(
                `Approved reservation term ${row.number} was not applied: ${failure.detail}`,
                loggerCtx,
            );
            return { outcome: 'reserve-refused', detail: failure.detail };
        }
    }

    private activeRows(ctx: RequestContext, orderId: string): Promise<Reservation[]> {
        return findBounded(this.connection.getRepository(ctx, Reservation), {
            where: { orderId, status: 'active' },
        });
    }

    // Clearing the one-time flag lets the expiry sweep notify again for the new end.
    private async lengthen(
        ctx: RequestContext,
        orderId: string,
        end: Date,
    ): Promise<ReservationTermApplyOutcome> {
        const active = await this.activeRows(ctx, orderId);
        if (active.length === 0) return 'no-active-reservation';
        const shorter = active.filter(row => row.expiresAt.getTime() < end.getTime());
        if (shorter.length === 0) return 'already-longer';
        const repo = this.connection.getRepository(ctx, Reservation);
        for (const row of shorter) {
            await repo.update(
                { id: row.id, status: 'active' },
                { expiresAt: end, interventionFlaggedAt: null },
            );
        }
        Logger.log(`Reservation of order ${orderId} now ends ${localDate(end)}`, loggerCtx);
        return 'applied';
    }

    private async confirmByRequester(
        ctx: RequestContext,
        row: ReservationTermRequest,
    ): Promise<void> {
        if (
            await stampStaffConfirmation(
                this.connection,
                ctx,
                row.orderId,
                row.requestedByAdministratorId,
            )
        ) {
            this.eventBus.publish(new OrderStaffConfirmedEvent(ctx, row.orderId));
        }
    }
}
