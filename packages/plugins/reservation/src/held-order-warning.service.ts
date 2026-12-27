import { Injectable } from '@nestjs/common';
import {
    Order,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { NotificationSender } from '@mivend/plugin-notification';
import { ctxQuery } from 'shared';

import { PAGE_SIZE, candidatesFrom } from './held-order-expiry.service';
import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import { OrderWaitTermsService } from './order-wait-terms.service';

// Tells the customer once, cancelWarningDays before an unreserved order is cancelled automatically.
@Injectable()
export class HeldOrderWarningService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
        private readonly terms: OrderWaitTermsService,
        private readonly sender: NotificationSender,
    ) {}

    async warnDue(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQuery<Array<{ id: string }>>(
            this.connection,
            ctx,
            `SELECT o.id::text AS id ${candidatesFrom('$1')}
                AND o."orderPlacedAt" > now() - interval '30 days'
              ORDER BY o."orderPlacedAt", o.id LIMIT ${PAGE_SIZE}`,
            [new Date()],
        );
        let warned = 0;
        for (const { id } of rows) {
            if (await this.warn(ctx, id)) warned += 1;
        }
        return warned;
    }

    private async warn(ctx: RequestContext, orderId: string): Promise<boolean> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId } });
        if (!order?.customerId) return false;
        const { autoCancelAt, autoCancelReason, terms } = await this.terms.termsOf(ctx, order);
        const warning = terms.find(t => t.kind === 'cancel-warning');
        const now = new Date();
        if (autoCancelReason !== 'held-order-expired' || !autoCancelAt || !warning?.endsAt)
            return false;
        if (now < warning.endsAt || now >= autoCancelAt) return false;
        const sourceId = `${order.code}:cancel-warning`;
        const sent = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM notification WHERE "sourceType" = $1 AND "sourceId" = $2 LIMIT 1`,
            [RESERVATION_NOTIFICATION_TYPES.cancelWarning, sourceId],
        );
        if (sent.length > 0) return false;
        const created = await this.sender.send(ctx, {
            recipientType: 'customer',
            recipientId: String(order.customerId),
            kind: 'warning',
            sourceType: RESERVATION_NOTIFICATION_TYPES.cancelWarning,
            sourceId,
            orderId: String(order.id),
            title: 'Order will be cancelled',
            message: `${order.code}|${autoCancelAt.toISOString()}`,
        });
        return created !== null;
    }
}
