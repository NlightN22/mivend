import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import {
    EventBus,
    PaymentStateTransitionEvent,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { CheckPolicyChangedEvent } from '@mivend/plugin-checks';
import { OrderDeliveryEditedEvent, OrderStaffConfirmedEvent } from '@mivend/plugin-reservation';
import { ctxQuery, subscribeAndLog } from 'shared';

import {
    IntegrationOutboxRecoveryService,
    NotSkippedError,
} from '../integration-outbox-recovery.service';
import { ERP_INTEGRATION_PLUGIN_OPTIONS } from '../types';
import type { ErpIntegrationPluginOptions } from '../types';
import {
    COURIER_POINT_UNCONFIRMED_SKIP_REASON,
    COURIER_WITHOUT_POINT_SKIP_REASON,
} from '../order-submitted.builder';
import { CREDIT_SKIP_REASON, OrderApprovalResolvedEvent } from '@mivend/plugin-external-approvals';
import { APPROVAL_SKIP_REASON } from './approval-send-hold';
import { PAYMENT_SKIP_REASON } from './payment-send-hold';
import { HELD_SKIP_REASON } from './order-send-hold.service';

const loggerCtx = 'HeldSendRedrive';
const SWEEP_LIMIT = 200;

// An approval skip is rebuilt only once the order no longer waits for an approval or a manager decision.
// A send held at pre-send-to-erp, or a courier order without a (confirmed) point, leaves a `skipped` row; a staff release or a policy that stops
// holding re-drives it through the normal rebuild, so a hold can never block the send for good.
@Injectable()
export class HeldSendRedriveService implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly connection: TransactionalConnection,
        private readonly recovery: IntegrationOutboxRecoveryService,
        private readonly requestContextService: RequestContextService,
        @Inject(ERP_INTEGRATION_PLUGIN_OPTIONS)
        private readonly options: ErpIntegrationPluginOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            OrderStaffConfirmedEvent,
            event => this.redrive(String(event.orderId)),
            loggerCtx,
        );
        subscribeAndLog(
            this.eventBus,
            OrderDeliveryEditedEvent,
            event => this.redrive(String(event.orderId)),
            loggerCtx,
        );
        subscribeAndLog(
            this.eventBus,
            OrderApprovalResolvedEvent,
            event => this.redrive(String(event.orderId)),
            loggerCtx,
        );
        subscribeAndLog(
            this.eventBus,
            PaymentStateTransitionEvent,
            async event => {
                if (event.toState === 'Settled') await this.redrive(String(event.order.id));
            },
            loggerCtx,
        );
        subscribeAndLog(
            this.eventBus,
            CheckPolicyChangedEvent,
            async event => {
                const wasHolding = event.before.consequence === 'hold' && event.before.enabled;
                if (event.stage === 'pre-send-to-erp' && wasHolding) await this.redrive();
            },
            loggerCtx,
        );
    }

    async redrive(orderId?: string): Promise<void> {
        await this.rebuildHeld(orderId, 1000);
    }

    // Periodic and idempotent: covers missed events, failed rebuilds (growing delay, given up after 7 days,
    // then left counted as skipped) and holds whose cause vanished with new data. Oldest attempt first.
    async sweep(): Promise<number> {
        return this.rebuildHeld(undefined, SWEEP_LIMIT);
    }

    private async rebuildHeld(orderId: string | undefined, limit: number): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQuery<Array<{ id: string }>>(
            this.connection,
            ctx,
            `SELECT id FROM integration_outbox
              WHERE event_type = 'order.confirmed' AND status = 'skipped'
                AND (last_error IN ($1, $4, $5, $7, $8)
                     OR (last_error = $6 AND NOT EXISTS (SELECT 1 FROM "order" o
                          WHERE o.id::text = payload ->> 'orderId'
                            AND o."customFieldsApprovalstate" IN ('AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION')))
                     OR (last_error LIKE 'rebuild failed:%' AND ($3 OR (
                       created_at > now() - interval '7 days'
                       AND (last_error_at IS NULL OR last_error_at <= now() - GREATEST(
                            interval '5 minutes', LEAST(interval '1 day', last_error_at - created_at)))))))
                AND ($2::text IS NULL OR payload ->> 'orderId' = $2)
              ORDER BY last_error_at ASC NULLS FIRST, id LIMIT ${limit}`,
            [
                HELD_SKIP_REASON,
                orderId ?? null,
                orderId !== undefined,
                COURIER_WITHOUT_POINT_SKIP_REASON,
                COURIER_POINT_UNCONFIRMED_SKIP_REASON,
                APPROVAL_SKIP_REASON,
                PAYMENT_SKIP_REASON,
                CREDIT_SKIP_REASON,
            ],
        );
        let queued = 0;
        for (const row of rows) {
            try {
                if ((await this.recovery.rebuildSkipped(ctx, Number(row.id))) === 'queued') {
                    queued += 1;
                }
            } catch (error) {
                if (error instanceof NotSkippedError) continue;
                Logger.error(`Re-drive of held send ${row.id} failed: ${String(error)}`, loggerCtx);
            }
        }
        return queued;
    }
}
