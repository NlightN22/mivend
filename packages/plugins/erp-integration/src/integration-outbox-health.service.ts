import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { HELD_SKIP_REASON } from './order-checks/order-send-hold.service';
import { APPROVAL_SKIP_REASON } from './order-checks/approval-send-hold';
import { PAYMENT_SKIP_REASON } from './order-checks/payment-send-hold';
import { CREDIT_SKIP_REASON } from '@mivend/plugin-external-approvals';
import { sanitizeErrorText } from './error-text';
import { ExchangeAttentionRuleService } from './exchange-attention-rule.service';
import { mergeOutboxHealth } from './outbox-health';
import type { OutboxHealthByEventType } from './outbox-health';

@Injectable()
export class IntegrationOutboxHealthService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly attentionRules: ExchangeAttentionRuleService,
    ) {}

    async getHealthByEventType(ctx: RequestContext): Promise<OutboxHealthByEventType[]> {
        const { outbox: rule } = await this.attentionRules.rules(ctx);
        const rows = await ctxQueryBounded<OutboxHealthByEventType>(
            this.connection,
            ctx,
            `
            SELECT
                e.event_type AS "eventType",
                COUNT(*) FILTER (WHERE e.status = 'pending')::int AS pending,
                COUNT(*) FILTER (WHERE e.status = 'failed')::int AS failed,
                COUNT(*) FILTER (WHERE e.status = 'skipped' AND NOT COALESCE(e.last_error = ANY($1::text[]), false))::int AS skipped,
                COUNT(*) FILTER (WHERE e.status = 'skipped' AND e.last_error = ANY($1::text[]))::int AS held,
                MIN(e.created_at) FILTER (WHERE e.status = 'pending') AS "oldestPendingAt",
                COUNT(*) FILTER (WHERE e.status = 'failed' OR (e.status = 'pending'
                    AND (e.created_at < now() - make_interval(mins => $2) OR e.retry_count > $3)))::int AS stuck,
                COALESCE(MAX(e.retry_count) FILTER (WHERE e.status IN ('pending', 'failed')), 0)::int AS "maxRetryCount",
                MIN(e.next_retry_at) FILTER (WHERE e.status = 'pending') AS "nextRetryAt",
                MAX(e.published_at) AS "lastPublishedAt",
                (ARRAY_AGG(e.last_error ORDER BY e.last_error_at DESC)
                    FILTER (WHERE e.last_error IS NOT NULL AND e.status IN ('pending', 'failed')))[1]
                    AS "lastError",
                MAX(e.last_error_at) FILTER (WHERE e.status IN ('pending', 'failed')) AS "lastErrorAt",
                (ARRAY_AGG(e.last_error ORDER BY e.last_error_at DESC)
                    FILTER (WHERE e.status = 'skipped' AND NOT COALESCE(e.last_error = ANY($1::text[]), false)))[1]
                    AS "lastSkipReason"
            FROM integration_outbox e
            WHERE NOT (e.status = 'skipped' AND e.event_type = 'order.confirmed' AND EXISTS (
                SELECT 1 FROM "order" o WHERE o.id = CASE WHEN e.payload ->> 'orderId' ~ '^[1-9][0-9]{0,8}$' THEN (e.payload ->> 'orderId')::int END AND o.state = 'Cancelled'))
            GROUP BY e.event_type
            ORDER BY e.event_type
        `,
            [
                [HELD_SKIP_REASON, APPROVAL_SKIP_REASON, PAYMENT_SKIP_REASON, CREDIT_SKIP_REASON],
                rule.pendingOlderThanMinutes,
                rule.retriesAbove,
            ],
        );
        return mergeOutboxHealth(
            rows.map(r => ({
                ...r,
                lastError: sanitizeErrorText(r.lastError),
                lastSkipReason: sanitizeErrorText(r.lastSkipReason),
            })),
        );
    }
}
