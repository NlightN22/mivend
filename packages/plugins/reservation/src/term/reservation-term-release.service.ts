import { Injectable } from '@nestjs/common';
import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { ReservationTermRequest } from '../entities/reservation-term-request.entity';
import { ReservationService } from '../reservation.service';
import { ReservationTermRequestPort } from './reservation-term-request.port';

export const STAFF_RELEASE_REASON = 'The reservation was released by staff';

// A manual release or the prepaid safety valve overrules a waiting term: its late approval must not reserve or lengthen again.
@Injectable()
export class ReservationTermReleaseService {
    constructor(
        private connection: TransactionalConnection,
        private reservations: ReservationService,
        private port: ReservationTermRequestPort,
    ) {}

    release(ctx: RequestContext, orderId: ID, reason = STAFF_RELEASE_REASON): Promise<number> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, async txCtx => {
            const released = await this.reservations.releaseReservations(txCtx, orderId);
            const repo = this.connection.getRepository(txCtx, ReservationTermRequest);
            const open = await repo.findOne({
                where: { orderId: String(orderId), status: 'submitted' },
            });
            if (open) {
                // save, not update: the change journal needs the row identity.
                Object.assign(open, {
                    status: 'cancelled',
                    statusReason: reason,
                    decidedAt: new Date(),
                });
                await repo.save(open);
                await this.port.withdraw(txCtx, Number(open.id), open.version);
            }
            return released;
        });
    }
}
