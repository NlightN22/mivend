import { Injectable, Logger } from '@nestjs/common';
import {
    Order,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { ctxQuery } from 'shared';

import { heldByOpenApprovalWait } from './open-approval-hold';
import { OrderCancellationService } from './order-cancellation.service';
import { ReservationSettings } from './reservation-settings';
import { loggerCtx } from './types';

const PAGE_SIZE = 200;

export interface HeldExpiryResult {
    cancelled: number;
    refused: number;
}

interface DueRow {
    id: string;
    placedAt: string;
}

type Cursor = { placedAt: string; id: string };
// Never reserved, placed, not with the ERP, not paid, no open approval or term request; $2 is the current time.
const DUE_FROM = `FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."orderPlacedAt" IS NOT NULL
                AND o."customFieldsReservationstate" = 'AWAITING_CONFIRMATION'
                AND COALESCE(o."customFieldsApprovalstate", '') <> 'AWAITING_APPROVAL'
                AND COALESCE(o."customFieldsIsexternal", false) = false
                AND o."customFieldsErporderid" IS NULL
                AND NOT EXISTS (SELECT 1 FROM reservation r
                                 WHERE r."orderId" = o.id::text AND r."creationMethod" <> 'soft-hold')
                AND NOT EXISTS (SELECT 1 FROM reservation_term_request t
                                 WHERE t."orderId" = o.id::text AND t.status = 'submitted')
                AND NOT EXISTS (SELECT 1 FROM payment p WHERE p."orderId" = o.id AND p.state = 'Settled')
                AND NOT ${heldByOpenApprovalWait('$2')}
                AND o."orderPlacedAt" + make_interval(days => $1::int) <= now()`;

// An order held in the confirmation queue never gets a reserve, so it lives as long as one would from placement.
@Injectable()
export class HeldOrderExpiryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
        private readonly cancellation: OrderCancellationService,
        private readonly settings: ReservationSettings,
    ) {}

    // Keyset by (orderPlacedAt, id): an order the cancel flow refuses stays due but is never re-read within a run.
    async expireDue(): Promise<HeldExpiryResult> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const result: HeldExpiryResult = { cancelled: 0, refused: 0 };
        let firstError: unknown;
        let cursor: Cursor | null = null;
        for (;;) {
            const page: DueRow[] = await this.findPage(ctx, cursor);
            for (const { id } of page) {
                try {
                    const outcome = await this.cancellation.cancel(ctx, id, 'held-order-expired', {
                        requestRegistered: false,
                        stillDue: (txCtx, locked) => this.isStillDue(txCtx, locked),
                    });
                    if (outcome.kind === 'cancelled') result.cancelled += 1;
                    else if (outcome.kind === 'left-to-erp' || outcome.kind === 'not-cancellable') {
                        result.refused += 1;
                        const why = outcome.kind === 'left-to-erp' ? 'left-to-erp' : outcome.reason;
                        Logger.warn(`Held order ${id} was not expired: ${why}`, loggerCtx);
                    }
                } catch (error) {
                    Logger.error(
                        `Held-order expiry of order ${id} failed: ${String(error)}`,
                        loggerCtx,
                    );
                    firstError ??= error;
                }
            }
            if (page.length < PAGE_SIZE) break;
            const last: DueRow = page[page.length - 1]!;
            cursor = { placedAt: last.placedAt, id: last.id };
        }
        if (firstError !== undefined) throw firstError;
        return result;
    }

    private findPage(ctx: RequestContext, cursor: Cursor | null): Promise<DueRow[]> {
        return ctxQuery<DueRow[]>(
            this.connection,
            ctx,
            `SELECT o.id::text AS id, o."orderPlacedAt"::text AS "placedAt" ${DUE_FROM}
                ${cursor ? 'AND (o."orderPlacedAt", o.id) > ($3::timestamp, $4::int)' : ''}
              ORDER BY o."orderPlacedAt", o.id LIMIT ${PAGE_SIZE}`,
            [...this.dueParams(), ...(cursor ? [cursor.placedAt, cursor.id] : [])],
        );
    }

    private dueParams(): [number, Date] {
        return [this.settings.defaultReservationDays(), new Date()];
    }

    private async isStillDue(ctx: RequestContext, order: Order): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 ${DUE_FROM} AND o.id::text = $3 LIMIT 1`,
            [...this.dueParams(), String(order.id)],
        );
        return rows.length > 0;
    }
}
