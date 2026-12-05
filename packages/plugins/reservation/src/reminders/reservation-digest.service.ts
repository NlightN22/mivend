import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NotificationSender, todayIso } from '@mivend/plugin-notification';
import { ctxQuery, withAggregateLock } from 'shared';

import { localDate } from '../term/reservation-term-dates';
import { loggerCtx } from '../types';
import { DIGESTS, digestMessage } from './reservation-digest-text';
import type { ReservationReminderKind } from './reservation-reminder.types';

const PENDING_CEILING = 500;
const DAY_CEILING = 5_000;

interface Pending {
    recipient: string;
    kind: ReservationReminderKind;
}

// One notification per recipient, kind and day: later entries of the day rewrite it with the whole list.
@Injectable()
export class ReservationDigestService {
    constructor(
        private connection: TransactionalConnection,
        private sender: NotificationSender,
    ) {}

    async deliver(ctx: RequestContext, now = new Date()): Promise<number> {
        const pending = await ctxQuery<Pending[]>(
            this.connection,
            ctx,
            `SELECT DISTINCT "recipientAdministratorId" AS recipient, kind FROM reservation_reminder
              WHERE "digestDay" IS NULL LIMIT ${PENDING_CEILING}`,
        );
        let sent = 0;
        let firstError: unknown;
        for (const item of pending) {
            try {
                if (await this.deliverOne(ctx, item, now)) sent += 1;
            } catch (error) {
                // One failing recipient must not starve the others; its rows stay pending.
                Logger.error(
                    `Reservation digest ${item.kind} for ${item.recipient} failed: ${String(error)}`,
                    loggerCtx,
                );
                firstError ??= error;
            }
        }
        if (firstError !== undefined) throw firstError;
        return sent;
    }

    private deliverOne(
        ctx: RequestContext,
        { recipient, kind }: Pending,
        now: Date,
    ): Promise<boolean> {
        const day = todayIso(now);
        const key = `reservation-digest:${kind}:${recipient}`;
        return withAggregateLock(this.connection, ctx, key, async txCtx => {
            const marked = await ctxQuery<Array<{ count: number }>>(
                this.connection,
                txCtx,
                `WITH marked AS (UPDATE reservation_reminder SET "digestDay" = $3
                  WHERE "recipientAdministratorId" = $1 AND kind = $2 AND "digestDay" IS NULL RETURNING 1)
                 SELECT count(*)::int AS count FROM marked`,
                [recipient, kind, day],
            );
            if (!marked[0]?.count) return false;
            const rows = await ctxQuery<Array<{ orderCode: string; endsAt: Date }>>(
                this.connection,
                txCtx,
                `SELECT "orderCode", "endsAt" FROM reservation_reminder
                  WHERE "recipientAdministratorId" = $1 AND kind = $2 AND "digestDay" = $3
                  ORDER BY "endsAt", "orderCode" LIMIT ${DAY_CEILING}`,
                [recipient, kind, day],
            );
            const digest = DIGESTS[kind];
            await this.sender.send(txCtx, {
                recipientType: 'administrator',
                recipientId: recipient,
                kind: digest.kind,
                sourceType: digest.sourceType,
                sourceId: day,
                title: digest.title,
                message: digestMessage(
                    rows.map(row => ({ orderCode: row.orderCode, day: localDate(row.endsAt) })),
                ),
            });
            return true;
        });
    }
}
