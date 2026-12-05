import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { ReminderEntry } from './reservation-reminder.types';

@Injectable()
export class ReservationReminderLedger {
    constructor(private connection: TransactionalConnection) {}

    // One row per reserve, kind, end date and recipient: a repeat is ignored.
    async add(ctx: RequestContext, entry: ReminderEntry): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO reservation_reminder
                (uuid, "reservationId", "orderCode", kind, "endsAt", "recipientAdministratorId")
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT ("reservationId", kind, "endsAt", "recipientAdministratorId") DO NOTHING`,
            [
                randomUUID(),
                entry.reservationId,
                entry.orderCode,
                entry.kind,
                entry.endsAt,
                entry.recipientAdministratorId,
            ],
        );
    }
}
