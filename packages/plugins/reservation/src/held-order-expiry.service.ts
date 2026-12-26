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
import { OrderWaitTermsService } from './order-wait-terms.service';
import { loggerCtx } from './types';

export const PAGE_SIZE = 200;

export interface HeldExpiryResult {
    cancelled: number;
    refused: number;
}

interface DueRow {
    id: string;
    placedAt: string;
}

type Cursor = { placedAt: string; id: string };
// Candidates only: queued or failed, no active reserve, placed, not with the ERP, not paid, no open approval or term request;
// the term itself is orderWaitTerms (one place for the sweep and the order card).
export const candidatesFrom = (now: string): string => `FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."orderPlacedAt" IS NOT NULL
                AND o."customFieldsReservationstate" IN ('AWAITING_CONFIRMATION', 'FAILED', 'RELEASED')
                AND COALESCE(o."customFieldsApprovalstate", '') <> 'AWAITING_APPROVAL'
                AND COALESCE(o."customFieldsIsexternal", false) = false
                AND o."customFieldsErporderid" IS NULL
                AND NOT EXISTS (SELECT 1 FROM reservation r
                                 WHERE r."orderId" = o.id::text AND r.status = 'active' AND r."creationMethod" <> 'soft-hold')
                AND NOT EXISTS (SELECT 1 FROM reservation_term_request t
                                 WHERE t."orderId" = o.id::text AND t.status = 'submitted')
                AND NOT EXISTS (SELECT 1 FROM payment p WHERE p."orderId" = o.id AND p.state = 'Settled')
                AND NOT ${heldByOpenApprovalWait(now)}`;

// $1 is the earliest any term can run out, in days.
export const DUE_FROM = `${candidatesFrom('$2')}
                AND o."orderPlacedAt" + make_interval(days => $1::int) <= now()`;

// An order held in the confirmation queue never gets a reserve, so it lives as long as one would from placement.
@Injectable()
export class HeldOrderExpiryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
        private readonly cancellation: OrderCancellationService,
        private readonly terms: OrderWaitTermsService,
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
                    if (!(await this.termRanOut(ctx, id))) continue;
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

    // 1 day is the earliest any term can run out; the exact term is the order's own (orderWaitTerms).
    private dueParams(): [number, Date] {
        return [1, new Date()];
    }

    private async termRanOut(ctx: RequestContext, orderId: string): Promise<boolean> {
        const found = await this.terms.termsOfId(ctx, orderId);
        return (
            found?.autoCancelReason === 'held-order-expired' &&
            found.autoCancelAt !== null &&
            found.autoCancelAt <= new Date()
        );
    }

    private async isStillDue(ctx: RequestContext, order: Order): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 ${DUE_FROM} AND o.id::text = $3 LIMIT 1`,
            [...this.dueParams(), String(order.id)],
        );
        return rows.length > 0 && (await this.termRanOut(ctx, String(order.id)));
    }
}
