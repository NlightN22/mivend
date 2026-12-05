import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import {
    EventBus,
    HistoryService,
    Logger,
    Order,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ContractService, CounterpartyService } from '@mivend/plugin-counterparty';
import { PackagingPolicyService } from '@mivend/plugin-moq';
import { findBounded, withAggregateLock, withSavepoint } from 'shared';

import { ReservationTermRequest } from '../entities/reservation-term-request.entity';
import type { Reservation } from '../entities/reservation.entity';
import { OrderChecksService } from '../order-checks.service';
import { OrderPrepaidPortRegistry } from '../order-prepaid.port';
import { ReservationAvailabilityService } from '../reservation-availability.service';
import {
    ErpExportDataMissingError,
    InvalidMultiplicityError,
    OrderNotEligibleError,
} from '../reservation-errors';
import { assertApprovalOpen, assertOrderSellable, loadReservableOrder } from '../reservation-gates';
import { ReservationService } from '../reservation.service';
import { stampStaffConfirmation } from '../reservation-staff-confirm';
import { OrderStaffConfirmedEvent } from '../reservation.events';
import { SoftReservationService } from '../soft-reservation.service';
import { loggerCtx } from '../types';
import { addDays, localDate, totalDaysFrom } from './reservation-term-dates';
import {
    activeRows,
    assertTotal,
    firstReservedAt,
    planFor,
    termError,
} from './reservation-term-plan';
import { ReservationTermRequestPort } from './reservation-term-request.port';
import { MAX_JUSTIFICATION, RESERVATION_TERM_ERRORS } from './reservation-term.types';
import type { ReservationTermKind } from './reservation-term.types';

interface Draft {
    kind: ReservationTermKind;
    requestedDays: number;
    totalDays: number;
    currentExpiresAt: Date | null;
    targetExpiresAt: Date | null;
    justification: string | null;
}

// Every manual term is filed for the approvals service; nothing is reserved or lengthened here (docs/reservation-policy.md).
@Injectable()
export class ReservationTermService {
    constructor(
        private connection: TransactionalConnection,
        private eventBus: EventBus,
        private accessScope: AccessScopeService,
        private history: HistoryService,
        private reservations: ReservationService,
        private availabilityService: ReservationAvailabilityService,
        private counterpartyService: CounterpartyService,
        private contractService: ContractService,
        private packagingPolicyService: PackagingPolicyService,
        private orderChecks: OrderChecksService,
        private prepaid: OrderPrepaidPortRegistry,
        private port: ReservationTermRequestPort,
        private softReservations: SoftReservationService,
    ) {}

    // An order that already holds an automatic reserve is only stamped as staff-confirmed: no term is chosen.
    async requestConfirm(
        ctx: RequestContext,
        orderId: ID,
        days: number,
        justification?: string | null,
    ): Promise<Reservation[]> {
        if (!Number.isInteger(days) || days <= 0) {
            throw new UserInputError('reservationDays must be a positive integer');
        }
        try {
            return await this.underOrderLock(ctx, orderId, async txCtx => {
                await assertApprovalOpen(this.connection, txCtx, orderId);
                const active = await activeRows(this.connection, txCtx, orderId);
                if (active.length > 0) {
                    await this.stamp(txCtx, orderId);
                    return active;
                }
                const order = await loadReservableOrder(this.connection, txCtx, orderId);
                if (order.customFields?.reservationState === 'RESERVED') return [];
                if (await this.orderChecks.isHeld(txCtx, String(order.id))) {
                    throw new OrderNotEligibleError(
                        'Order is held by its checks; fix the findings first',
                    );
                }
                await assertOrderSellable(
                    {
                        connection: this.connection,
                        availabilityService: this.availabilityService,
                        counterpartyService: this.counterpartyService,
                        contractService: this.contractService,
                        packagingPolicyService: this.packagingPolicyService,
                    },
                    txCtx,
                    order,
                );
                const now = new Date();
                const end = addDays(now, days);
                const first = await firstReservedAt(this.connection, txCtx, orderId);
                await this.file(txCtx, order, {
                    kind: 'confirm',
                    requestedDays: days,
                    totalDays: first ? totalDaysFrom(first, end) : days,
                    currentExpiresAt: null,
                    targetExpiresAt: null,
                    justification: justification?.trim().slice(0, MAX_JUSTIFICATION) || null,
                });
                await this.hold(txCtx, orderId);
                return [];
            });
        } catch (error) {
            if (
                error instanceof InvalidMultiplicityError ||
                error instanceof ErpExportDataMissingError
            ) {
                await this.reservations.markReservationFailed(ctx, orderId);
            }
            throw error;
        }
    }

    async requestExtension(
        ctx: RequestContext,
        orderId: ID,
        newEndDate: string,
        justification: string,
    ): Promise<ReservationTermRequest> {
        const reason = justification.trim().slice(0, MAX_JUSTIFICATION);
        if (!reason) throw termError(RESERVATION_TERM_ERRORS.reason, 'A reason is required');
        return this.underOrderLock(ctx, orderId, async txCtx => {
            const order = await loadReservableOrder(this.connection, txCtx, orderId);
            const plan = await planFor(this.connection, txCtx, orderId, newEndDate);
            return this.file(txCtx, order, { kind: 'extend', justification: reason, ...plan });
        });
    }

    // The failed document goes out again as its next version, recomputed from today's reservation.
    async resend(ctx: RequestContext, requestId: ID): Promise<ReservationTermRequest> {
        const found = await this.findOne(ctx, requestId);
        return this.underOrderLock(ctx, found.orderId, async txCtx => {
            const txRepo = this.connection.getRepository(txCtx, ReservationTermRequest);
            const row = await txRepo.findOneOrFail({ where: { id: requestId } });
            const latest = await txRepo.findOne({
                where: { orderId: row.orderId },
                order: { id: 'DESC' },
            });
            if (
                row.status !== 'failed' ||
                row.failureCode === 'total-above-cap' ||
                String(latest?.id) !== String(row.id)
            ) {
                throw termError(
                    RESERVATION_TERM_ERRORS.notResendable,
                    'This request cannot be sent again',
                );
            }
            const order = await loadReservableOrder(this.connection, txCtx, row.orderId);
            if (row.kind === 'extend') {
                Object.assign(
                    row,
                    await planFor(
                        this.connection,
                        txCtx,
                        row.orderId,
                        localDate(row.targetExpiresAt!),
                    ),
                );
            } else {
                await assertApprovalOpen(this.connection, txCtx, row.orderId);
                const first = await firstReservedAt(this.connection, txCtx, row.orderId);
                row.totalDays = first
                    ? totalDaysFrom(first, addDays(new Date(), row.requestedDays))
                    : row.requestedDays;
                assertTotal(row.totalDays);
            }
            Object.assign(row, {
                status: 'submitted',
                version: row.version + 1,
                prepaid: await this.prepaid.isPrepaid(txCtx, String(order.id)),
                initiatorErpId: await this.initiator(txCtx),
                requestedByAdministratorId: String(ctx.activeUserId),
                statusReason: null,
                failureCode: null,
                approvalId: null,
                decidedAt: null,
            });
            const saved = await txRepo.save(row);
            await this.port.enqueue(txCtx, Number(saved.id));
            if (saved.kind === 'confirm') await this.hold(txCtx, row.orderId);
            await this.note(txCtx, order.id, `Reservation term request ${saved.number} sent again`);
            return saved;
        });
    }

    async findOne(ctx: RequestContext, requestId: ID): Promise<ReservationTermRequest> {
        const found = await this.connection
            .getRepository(ctx, ReservationTermRequest)
            .findOne({ where: { id: requestId } });
        if (!found) throw new UserInputError('Reservation term request not found');
        return found;
    }

    findForOrder(ctx: RequestContext, orderId: ID): Promise<ReservationTermRequest[]> {
        return findBounded(this.connection.getRepository(ctx, ReservationTermRequest), {
            where: { orderId: String(orderId) },
            order: { id: 'DESC' },
        });
    }

    private underOrderLock<T>(
        ctx: RequestContext,
        orderId: ID,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, work);
    }

    private async initiator(ctx: RequestContext): Promise<string> {
        const erpId = await this.accessScope.getActorErpId(ctx);
        if (!erpId) {
            throw termError(
                RESERVATION_TERM_ERRORS.noErpId,
                'Your account has no ERP user, so the term cannot be sent for approval',
            );
        }
        return erpId;
    }

    // Callers hold the order lock: it serializes the per-order number and the single open request.
    private async file(
        ctx: RequestContext,
        order: Order,
        draft: Draft,
    ): Promise<ReservationTermRequest> {
        assertTotal(draft.totalDays);
        const repo = this.connection.getRepository(ctx, ReservationTermRequest);
        const orderId = String(order.id);
        if (await repo.count({ where: { orderId, status: 'submitted' } })) {
            throw termError(
                RESERVATION_TERM_ERRORS.open,
                'A reservation term request of this order is already waiting for a decision',
            );
        }
        const ordinal = (await repo.count({ where: { orderId } })) + 1;
        const saved = await repo.save(
            new ReservationTermRequest({
                ...draft,
                orderId,
                number: `${order.code}-${String(ordinal).padStart(2, '0')}`,
                status: 'submitted',
                version: 1,
                prepaid: await this.prepaid.isPrepaid(ctx, orderId),
                requestedByAdministratorId: String(ctx.activeUserId),
                initiatorErpId: await this.initiator(ctx),
            }),
        );
        await this.port.enqueue(ctx, Number(saved.id));
        const what =
            draft.kind === 'extend'
                ? `extension to ${localDate(draft.targetExpiresAt!)}`
                : `reservation for ${draft.requestedDays} days`;
        await this.note(ctx, order.id, `Reservation term request ${saved.number}: ${what}`);
        return saved;
    }

    // A short soft hold while the confirmation waits; failing to take it never fails the filing.
    private async hold(ctx: RequestContext, orderId: ID): Promise<void> {
        try {
            await withSavepoint(this.connection, ctx, () =>
                this.softReservations.softReserveOrder(ctx, orderId),
            );
        } catch (error) {
            Logger.warn(`Soft hold of order ${orderId} failed: ${String(error)}`, loggerCtx);
        }
    }

    private async stamp(ctx: RequestContext, orderId: ID): Promise<void> {
        if (
            ctx.activeUserId != null &&
            (await stampStaffConfirmation(this.connection, ctx, orderId, ctx.activeUserId))
        ) {
            this.eventBus.publish(new OrderStaffConfirmedEvent(ctx, orderId));
        }
    }

    private async note(ctx: RequestContext, orderId: ID, note: string): Promise<void> {
        await this.history.createHistoryEntryForOrder(
            { ctx, orderId, type: HistoryEntryType.ORDER_NOTE, data: { note } },
            false,
        );
    }
}
