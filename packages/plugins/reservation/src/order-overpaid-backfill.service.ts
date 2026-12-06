import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CheckStaleRequestService } from '@mivend/plugin-checks';
import { ctxQuery } from 'shared';

import { OrderChecksService } from './order-checks.service';

export const OVERPAID_BACKFILL_KIND = 'order-overpaid-backfill';
const PAGE_SIZE = 200;

// Orders overpaid before the check existed hold no stored finding: one migration-written request runs their on-edit checks once.
@Injectable()
export class OrderOverpaidBackfillService implements OnModuleInit {
    constructor(
        private connection: TransactionalConnection,
        private requests: CheckStaleRequestService,
        private orderChecks: OrderChecksService,
    ) {}

    onModuleInit(): void {
        this.requests.registerHandler(OVERPAID_BACKFILL_KIND, (ctx, _key, heartbeat) =>
            this.backfill(ctx, heartbeat).then(() => undefined),
        );
    }

    async backfill(ctx: RequestContext, heartbeat?: () => Promise<void>): Promise<number> {
        let done = 0;
        let lastId = 0;
        for (;;) {
            const rows = await this.candidates(ctx, lastId);
            for (const row of rows) {
                try {
                    await this.orderChecks.run(ctx, String(row.id), 'on-edit');
                } catch (error) {
                    this.orderChecks.recordFailure(String(row.id), 'on-edit', error);
                }
            }
            done += rows.length;
            if (rows.length < PAGE_SIZE) return done;
            await heartbeat?.();
            lastId = rows[rows.length - 1].id;
        }
    }

    candidates(ctx: RequestContext, afterId: number): Promise<Array<{ id: number }>> {
        return ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.id > $1 AND o.state <> 'Cancelled' AND o.active = false
                AND o."customFieldsErppaidamount" > o."subTotalWithTax" + o."shippingWithTax"
                AND NOT EXISTS (SELECT 1 FROM check_result r WHERE r."subjectType" = 'order'
                                AND r."subjectId" = o.id::text AND r."checkCode" = 'order.overpaid')
              ORDER BY o.id LIMIT ${PAGE_SIZE}`,
            [afterId],
        );
    }
}
