import { Injectable, Logger } from '@nestjs/common';
import {
    Order,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { ctxQuery } from 'shared';

import { OrderCancellationService } from './order-cancellation.service';
import { ReservationSettings } from './reservation-settings';
import { loggerCtx } from './types';

const SWEEP_LIMIT = 200;
// Never reserved, placed, not with the ERP, not paid, and no open external approval request.
const DUE_FROM = `FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."orderPlacedAt" IS NOT NULL
                AND o."customFieldsReservationstate" = 'AWAITING_CONFIRMATION'
                AND COALESCE(o."customFieldsApprovalstate", '') <> 'AWAITING_APPROVAL'
                AND COALESCE(o."customFieldsIsexternal", false) = false
                AND o."customFieldsErporderid" IS NULL
                AND NOT EXISTS (SELECT 1 FROM reservation r WHERE r."orderId" = o.id::text)
                AND NOT EXISTS (SELECT 1 FROM payment p WHERE p."orderId" = o.id AND p.state = 'Settled')
                AND o."orderPlacedAt" + make_interval(days => COALESCE(o."customFieldsReservationdays", $1::int)) <= now()`;

// An order held in the confirmation queue never gets a reserve, so it lives as long as one would from placement.
@Injectable()
export class HeldOrderExpiryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
        private readonly cancellation: OrderCancellationService,
        private readonly settings: ReservationSettings,
    ) {}

    async expireDue(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const due = await ctxQuery<{ id: string }[]>(
            this.connection,
            ctx,
            `SELECT o.id::text AS id ${DUE_FROM} ORDER BY o."orderPlacedAt" LIMIT ${SWEEP_LIMIT}`,
            [this.settings.defaultReservationDays()],
        );
        let cancelled = 0;
        let firstError: unknown;
        for (const { id } of due) {
            try {
                const outcome = await this.cancellation.cancel(ctx, id, 'held-order-expired', {
                    requestRegistered: false,
                    stillDue: (txCtx, locked) => this.isStillDue(txCtx, locked),
                });
                if (outcome.kind === 'cancelled') cancelled += 1;
            } catch (error) {
                Logger.error(
                    `Held-order expiry of order ${id} failed: ${String(error)}`,
                    loggerCtx,
                );
                firstError ??= error;
            }
        }
        if (firstError !== undefined) throw firstError;
        return cancelled;
    }

    private async isStillDue(ctx: RequestContext, order: Order): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 ${DUE_FROM} AND o.id::text = $2 LIMIT 1`,
            [this.settings.defaultReservationDays(), String(order.id)],
        );
        return rows.length > 0;
    }
}
