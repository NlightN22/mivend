import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';

import { ReservationSettings } from '../reservation-settings';
import { DueReserve, DueWindow, readDueReserves } from './due-reminders.query';
import { ReservationReminderLedger } from './reservation-reminder.ledger';

const BATCH = 200;
const DAY_MS = 86_400_000;

// Records what is due: ending reserves for the order's manager, ended and still held ones for the head.
@Injectable()
export class ReservationReminderService {
    constructor(
        private connection: TransactionalConnection,
        private hierarchy: ReportingHierarchyService,
        private ledger: ReservationReminderLedger,
        private settings: ReservationSettings,
    ) {}

    async recordDue(ctx: RequestContext, now = new Date()): Promise<void> {
        const until = new Date(now.getTime() + this.settings.endReminderDays() * DAY_MS);
        await this.record(ctx, { kind: 'ending', endsAfter: now, endsUntil: until });
        await this.record(ctx, { kind: 'overdue', endsAfter: null, endsUntil: now });
    }

    private async record(
        ctx: RequestContext,
        window: Omit<DueWindow, 'afterId' | 'limit'>,
    ): Promise<void> {
        let afterId = 0;
        for (;;) {
            const rows = await this.connection.withTransaction(ctx, async txCtx => {
                const due = await readDueReserves(this.connection, txCtx, {
                    ...window,
                    afterId,
                    limit: BATCH,
                });
                const heads = new Map<string, string[]>();
                for (const row of due) {
                    for (const recipient of await this.recipients(txCtx, window.kind, row, heads)) {
                        await this.ledger.add(txCtx, {
                            reservationId: String(row.id),
                            orderCode: row.orderCode,
                            kind: window.kind,
                            endsAt: row.endsAt,
                            recipientAdministratorId: recipient,
                        });
                    }
                }
                return due;
            });
            if (rows.length < BATCH) return;
            afterId = rows[rows.length - 1]!.id;
        }
    }

    private async recipients(
        ctx: RequestContext,
        kind: DueWindow['kind'],
        row: DueReserve,
        cache: Map<string, string[]>,
    ): Promise<string[]> {
        if (kind === 'ending') return row.managerId ? [row.managerId] : [];
        const erpId = row.managerErpId!;
        const found = cache.get(erpId) ?? (await this.hierarchy.heads(ctx, erpId));
        cache.set(erpId, found);
        return found;
    }
}
