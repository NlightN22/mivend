import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EventBus,
    Order,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { ContractService, CounterpartyService } from '@mivend/plugin-counterparty';
import { PackagingPolicyService } from '@mivend/plugin-moq';

import { lockStockLevelsInOrder } from './reservation-location-picker';
import { allocateReservationRows } from './reservation-allocation';
import { OrderChecksService } from './order-checks.service';
import { ReservationAvailabilityService } from './reservation-availability.service';
import { Reservation } from './entities/reservation.entity';
import { stampStaffConfirmation } from './reservation-staff-confirm';
import {
    OrderReservedEvent,
    OrderStaffConfirmedEvent,
    ReservationConfirmedEvent,
    ReservationReleasedEvent,
} from './reservation.events';
import {
    ApprovalPendingError,
    ErpExportDataMissingError,
    InvalidMultiplicityError,
    OrderNotEligibleError,
} from './reservation-errors';
import { ReservationDaysCeilingService } from './reservation-days-ceiling.service';
import { OrderReservationState, ReservationCreationMethod } from './types';
import { findBounded, withAggregateLock } from 'shared';
import { findErpExportGaps, findMultiplicityViolations } from './reservation-preflight';
import { writeOrderReservationState } from './reservation-order-state';
import { releaseSoftRows } from './soft-reservation';

@Injectable()
export class ReservationService {
    constructor(
        private connection: TransactionalConnection,
        private eventBus: EventBus,
        private availabilityService: ReservationAvailabilityService,
        private counterpartyService: CounterpartyService,
        private contractService: ContractService,
        private packagingPolicyService: PackagingPolicyService,
        private orderChecks: OrderChecksService,
        private ceilings: ReservationDaysCeilingService,
    ) {}

    async confirmOrder(
        ctx: RequestContext,
        orderId: ID,
        reservationDays: number,
    ): Promise<Reservation[]> {
        return this.reserveOrder(
            ctx,
            orderId,
            reservationDays,
            'manual',
            ctx.activeUserId ?? undefined,
        );
    }

    // Single transactional stock-check + write path for every trigger; idempotent per order;
    // reserves what is free, a shortfall is not an error (docs/order-flow.md "Reserve what is free").
    async reserveOrder(
        ctx: RequestContext,
        orderId: ID,
        reservationDays: number,
        trigger: ReservationCreationMethod,
        administratorId?: ID,
    ): Promise<Reservation[]> {
        if (!Number.isInteger(reservationDays) || reservationDays <= 0) {
            throw new UserInputError('reservationDays must be a positive integer');
        }

        try {
            return await withAggregateLock(
                this.connection,
                ctx,
                `reserve-order:${orderId}`,
                async txCtx => {
                    const reservationRepo = this.connection.getRepository(txCtx, Reservation);
                    const approvalState = await this.readApprovalState(txCtx, orderId);
                    if (approvalState === 'AWAITING_APPROVAL') throw new ApprovalPendingError();
                    if (approvalState === 'NEEDS_MANAGER_DECISION') {
                        throw new ApprovalPendingError('APPROVAL_NOT_PASSED');
                    }

                    const existingActive = await findBounded(reservationRepo, {
                        where: { orderId: String(orderId), status: 'active' },
                    });
                    if (existingActive.length > 0) {
                        if (
                            trigger === 'manual' &&
                            administratorId != null &&
                            (await stampStaffConfirmation(
                                this.connection,
                                txCtx,
                                orderId,
                                administratorId,
                            ))
                        ) {
                            this.eventBus.publish(new OrderStaffConfirmedEvent(txCtx, orderId));
                        }
                        return existingActive;
                    }

                    const order = await this.connection.getRepository(txCtx, Order).findOne({
                        where: { id: orderId },
                        relations: ['lines', 'lines.productVariant'],
                    });
                    if (!order) {
                        throw new OrderNotEligibleError('Order not found');
                    }
                    if (order.customFields?.isExternal === true) {
                        throw new OrderNotEligibleError('Orders from the ERP are managed there');
                    }
                    if (order.lines.length === 0) {
                        throw new OrderNotEligibleError('Order has no lines');
                    }
                    if (order.state === 'Cancelled') {
                        throw new OrderNotEligibleError('Order is cancelled');
                    }
                    // A person's days are refused above the ceiling; an automatic TTL is cut to it (external-approval keeps its own).
                    let days = reservationDays;
                    if (trigger === 'manual') {
                        await this.ceilings.assertReservable(txCtx, order, reservationDays);
                    } else if (trigger === 'auto-prepaid' || trigger === 'auto-trust-rule') {
                        days = await this.ceilings.clampDays(txCtx, order, reservationDays);
                    }
                    // RESERVED without active rows is an order that got no stock: it must not grab stock after its send.
                    if (order.customFields?.reservationState === 'RESERVED') return [];

                    // Before the gates below: a held order waits, its cause shown as a finding; no trigger waives it.
                    if (await this.orderChecks.isHeld(txCtx, String(order.id))) {
                        if (trigger === 'manual' || trigger === 'external-approval') {
                            throw new OrderNotEligibleError(
                                'Order is held by its checks; fix the findings first',
                            );
                        }
                        await this.setOrderReservationState(txCtx, order, 'AWAITING_CONFIRMATION');
                        return [];
                    }

                    // Defense in depth: same step as the moq OrderInterceptor (docs/order-flow.md).
                    const multiplicityViolations = await findMultiplicityViolations(
                        this.packagingPolicyService,
                        txCtx,
                        order,
                    );
                    if (multiplicityViolations.length > 0) {
                        throw new InvalidMultiplicityError(multiplicityViolations);
                    }

                    const branchId = order.customFields.branchId ?? null;
                    const candidateLocationIds = branchId
                        ? await this.availabilityService.findBranchStockLocationIds(txCtx, branchId)
                        : [];
                    const gaps = await findErpExportGaps(
                        {
                            connection: this.connection,
                            counterpartyService: this.counterpartyService,
                            contractService: this.contractService,
                        },
                        txCtx,
                        order,
                        candidateLocationIds,
                    );
                    if (gaps.missingCustomerId || gaps.missingContract || gaps.lines.length > 0) {
                        throw new ErpExportDataMissingError(
                            gaps.missingCustomerId,
                            gaps.lines,
                            gaps.missingContract,
                        );
                    }

                    // The own hold must not compete with the real allocation; a failure above keeps it.
                    await releaseSoftRows(this.connection, txCtx, orderId);
                    await lockStockLevelsInOrder(
                        this.connection,
                        txCtx,
                        [...new Set(order.lines.map(line => line.productVariantId))],
                        candidateLocationIds,
                    );

                    const { rows } = await allocateReservationRows(
                        this.connection,
                        txCtx,
                        order,
                        candidateLocationIds,
                        { branchId, reservationDays: days, trigger, administratorId },
                    );

                    const saved = await reservationRepo.save(rows);
                    await this.setOrderReservationState(txCtx, order, 'RESERVED');
                    for (const reservation of saved) {
                        this.eventBus.publish(
                            new ReservationConfirmedEvent(txCtx, reservation, order.code),
                        );
                    }
                    this.eventBus.publish(new OrderReservedEvent(txCtx, order.id, order.code));
                    return saved;
                },
            );
        } catch (error) {
            if (
                error instanceof InvalidMultiplicityError ||
                error instanceof ErpExportDataMissingError
            ) {
                await this.markReservationFailed(ctx, orderId);
            }
            throw error;
        }
    }

    // Plain string: the field belongs to the external approvals plugin, which depends on this one.
    private async readApprovalState(ctx: RequestContext, orderId: ID): Promise<string | undefined> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId }, select: ['id', 'customFields'] });
        return (order?.customFields as { approvalState?: string } | undefined)?.approvalState;
    }

    // Same lock as reserveOrder, so a release cannot slip between its active check and its insert.
    async releaseReservations(ctx: RequestContext, orderId: ID): Promise<number> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, async txCtx => {
            await releaseSoftRows(this.connection, txCtx, orderId);
            const releasedAt = new Date();
            // Conditional UPDATE ... RETURNING: concurrent releases each get only the rows they flipped.
            const result = await this.connection
                .getRepository(txCtx, Reservation)
                .createQueryBuilder()
                .update()
                .set({
                    status: 'released',
                    releasedAt,
                    erpReleaseOperationId: () => 'gen_random_uuid()::text',
                })
                .where('orderId = :orderId AND status = :status', {
                    orderId: String(orderId),
                    status: 'active',
                })
                .returning('*')
                .execute();
            const released = (result.raw as Array<Partial<Reservation>>).map(row =>
                Object.assign(new Reservation(), row),
            );
            if (released.length === 0) {
                return 0;
            }

            const order = await this.connection
                .getRepository(txCtx, Order)
                .findOne({ where: { id: orderId } });
            for (const reservation of released) {
                this.eventBus.publish(
                    new ReservationReleasedEvent(
                        txCtx,
                        reservation,
                        order?.code ?? String(orderId),
                    ),
                );
            }
            if (order) {
                await this.setOrderReservationState(txCtx, order, 'RELEASED');
            }
            return released.length;
        });
    }

    async findForOrder(ctx: RequestContext, orderId: ID): Promise<Reservation[]> {
        return findBounded(this.connection.getRepository(ctx, Reservation), {
            where: { orderId: String(orderId) },
            order: { reservedAt: 'DESC' },
        });
    }

    async setOrderReservationState(
        ctx: RequestContext,
        order: Order,
        state: OrderReservationState,
    ): Promise<void> {
        await writeOrderReservationState(this.connection, ctx, order, state);
    }

    // Same lock as reserveOrder, so a concurrent successful reserve is not overwritten with FAILED.
    private async markReservationFailed(ctx: RequestContext, orderId: ID): Promise<void> {
        await withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, async txCtx => {
            const active = await this.connection
                .getRepository(txCtx, Reservation)
                .count({ where: { orderId: String(orderId), status: 'active' } });
            const order = await this.connection
                .getRepository(txCtx, Order)
                .findOne({ where: { id: orderId } });
            if (!order || active > 0) {
                return;
            }
            await this.setOrderReservationState(txCtx, order, 'FAILED');
        });
    }
}
