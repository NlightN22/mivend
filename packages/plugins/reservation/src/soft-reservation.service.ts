import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractService, CounterpartyService } from '@mivend/plugin-counterparty';
import { PackagingPolicyService } from '@mivend/plugin-moq';
import { withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { Reservation } from './entities/reservation.entity';
import { allocateReservationRows } from './reservation-allocation';
import { ReservationAvailabilityService } from './reservation-availability.service';
import { lockStockLevelsInOrder } from './reservation-location-picker';
import { findErpExportGaps, findMultiplicityViolations } from './reservation-preflight';
import { ReservationSettings } from './reservation-settings';
import { releaseSoftRows } from './soft-reservation';

const SOFT_SWEEP_BATCH = 500;

// Internal hold of free stock while an order waits for an approval; the ERP and write-off paths never see it.
@Injectable()
export class SoftReservationService {
    constructor(
        private connection: TransactionalConnection,
        private availabilityService: ReservationAvailabilityService,
        private counterpartyService: CounterpartyService,
        private contractService: ContractService,
        private packagingPolicyService: PackagingPolicyService,
        private settings: ReservationSettings,
    ) {}

    // Best effort and silent: nothing here changes the reservation state or publishes an event.
    async softReserveOrder(ctx: RequestContext, orderId: ID): Promise<number> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, async txCtx => {
            const repo = this.connection.getRepository(txCtx, Reservation);
            const held = await repo.count({
                where: [
                    { orderId: String(orderId), status: 'active' },
                    { orderId: String(orderId), status: 'soft' },
                ],
            });
            if (held > 0) return 0;
            const order = await this.connection.getRepository(txCtx, Order).findOne({
                where: { id: orderId },
                relations: ['lines', 'lines.productVariant'],
            });
            if (
                !order ||
                order.customFields?.isExternal === true ||
                order.state === 'Cancelled' ||
                order.lines.length === 0 ||
                order.customFields?.reservationState === 'RESERVED'
            ) {
                return 0;
            }
            if (
                (await findMultiplicityViolations(this.packagingPolicyService, txCtx, order)).length
            ) {
                return 0;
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
            if (gaps.missingCustomerId || gaps.missingContract || gaps.lines.length > 0) return 0;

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
                {
                    branchId,
                    reservationDays: 0,
                    trigger: 'soft-hold',
                    soft: { holdMinutes: this.settings.softReservationMinutes() },
                },
            );
            await repo.save(rows);
            return rows.length;
        });
    }

    async releaseSoftReservations(ctx: RequestContext, orderId: ID): Promise<number> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, txCtx =>
            releaseSoftRows(this.connection, txCtx, orderId),
        );
    }

    // Bounded batches; SKIP LOCKED leaves rows another sweep or an order lock holder is flipping.
    async expireDueSoft(ctx: RequestContext, now: Date = new Date()): Promise<number> {
        let total = 0;
        for (;;) {
            const flipped = await this.connection.withTransaction(ctx, async txCtx => {
                const repo = this.connection.getRepository(txCtx, Reservation);
                const due = await repo
                    .createQueryBuilder('reservation')
                    .setLock('pessimistic_write')
                    .setOnLocked('skip_locked')
                    .where('reservation.status = :status', { status: 'soft' })
                    .andWhere('reservation.expiresAt <= :now', { now })
                    .orderBy('reservation.id', 'ASC')
                    .limit(SOFT_SWEEP_BATCH)
                    .getMany();
                if (due.length === 0) return 0;
                await repo.update(
                    { id: In(due.map(row => row.id)), status: 'soft' },
                    { status: 'expired', releasedAt: now },
                );
                return due.length;
            });
            total += flipped;
            if (flipped < SOFT_SWEEP_BATCH) return total;
        }
    }
}
