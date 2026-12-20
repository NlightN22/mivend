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
    ErpExportDataMissingError,
    InvalidMultiplicityError,
    OrderNotEligibleError,
} from './reservation-errors';
import { ReservationDaysCeilingService } from './reservation-days-ceiling.service';
import { OrderReservationState, ReservationCreationMethod } from './types';
import { findBounded, withAggregateLock } from 'shared';
import { Not } from 'typeorm';
import {
    assertApprovalOpen,
    assertOrderSellable,
    findApprovalBlock,
    isReserveSettled,
    loadReservableOrder,
} from './reservation-gates';
import { writeOrderReservationState } from './reservation-order-state';
import { ShortReservationRepricer } from './short-reservation-repricer';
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
        private repricer: ShortReservationRepricer,
    ) {}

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
                    const existingActive = await findBounded(reservationRepo, {
                        where: { orderId: String(orderId), status: 'active' },
                    });
                    if (existingActive.length > 0) {
                        if (
                            trigger === 'manual' &&
                            administratorId != null &&
                            // Already reserved: returned as is, but nothing is confirmed while an approval waits.
                            !(await findApprovalBlock(this.connection, txCtx, orderId)) &&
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
                    await assertApprovalOpen(this.connection, txCtx, orderId);

                    const order = await loadReservableOrder(this.connection, txCtx, orderId);
                    // An automatic TTL is cut to the ceiling; a manual term was decided by the approvals service.
                    let days = reservationDays;
                    if (trigger === 'auto-prepaid' || trigger === 'auto-trust-rule') {
                        days = await this.ceilings.clampDays(txCtx, order, reservationDays);
                    }
                    if (isReserveSettled(order)) return [];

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

                    const { branchId, candidateLocationIds } = await assertOrderSellable(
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

                    // The own hold must not compete with the real allocation; a failure above keeps it.
                    await releaseSoftRows(this.connection, txCtx, orderId);
                    await lockStockLevelsInOrder(
                        this.connection,
                        txCtx,
                        [...new Set(order.lines.map(line => line.productVariantId))],
                        candidateLocationIds,
                    );

                    // Only the first reservation reprices: a later shortage is on our side (docs/pricing.md).
                    const earlier = await reservationRepo.findOne({
                        where: { orderId: String(orderId), creationMethod: Not('soft-hold') },
                    });

                    const { rows, shortfalls } = await allocateReservationRows(
                        this.connection,
                        txCtx,
                        order,
                        candidateLocationIds,
                        { branchId, reservationDays: days, trigger, administratorId },
                    );

                    const saved = await reservationRepo.save(rows);
                    await this.setOrderReservationState(txCtx, order, 'RESERVED');
                    // In this transaction, so the order sent to the ERP after commit carries the new prices.
                    if (shortfalls.length > 0 && !earlier)
                        await this.repricer.reprice(txCtx, order.id);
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
    async markReservationFailed(ctx: RequestContext, orderId: ID): Promise<void> {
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
