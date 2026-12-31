import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import type { BroadcastScope } from './notification.service';
import { REFERENCE_REQUIRED_SOURCE_TYPES } from './broadcast-scope-clause';

export interface BroadcastReference {
    sourceType: string;
    orderId?: string | null;
    counterpartyId?: string | null;
}

// One visibility rule for the list, the live subscription and mark-read/resolve by id (#263, #276).
@Injectable()
export class NotificationScopeService {
    constructor(
        private orderVisibility: OrderVisibilityService,
        private counterparties: CounterpartyService,
    ) {}

    async listScope(ctx: RequestContext): Promise<BroadcastScope> {
        return {
            orders: await this.orderVisibility.visibleOrderPredicate(
                ctx,
                '"notification"."orderId"',
                true,
            ),
            counterparties: await this.counterparties.visibleIdsSql(ctx, true),
        };
    }

    async canSeeBroadcast(ctx: RequestContext, ref: BroadcastReference): Promise<boolean> {
        if (ref.orderId) {
            return (await this.orderVisibility.visibleIds(ctx, [ref.orderId])).has(ref.orderId);
        }
        if (ref.counterpartyId) {
            return (
                await this.counterparties.visibleIdsAmong(ctx, [ref.counterpartyId], true)
            ).includes(ref.counterpartyId);
        }
        if (!REFERENCE_REQUIRED_SOURCE_TYPES.includes(ref.sourceType)) return true;
        return (await this.counterparties.visibleIdsSql(ctx, true)) === null;
    }
}
