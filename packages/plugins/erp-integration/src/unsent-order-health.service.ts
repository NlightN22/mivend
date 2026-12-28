import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { ExchangeAttentionRuleService } from './exchange-attention-rule.service';

export interface UnsentOrderHealth {
    kind: 'failed' | 'waiting';
    count: number;
    stuck: number;
    oldestAt: Date | null;
    attention: boolean;
}

// Portal orders that never reached the outbox: reservation FAILED, or AWAITING_CONFIRMATION (#525).
@Injectable()
export class UnsentOrderHealthService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly attentionRules: ExchangeAttentionRuleService,
    ) {}

    async getUnsentOrders(ctx: RequestContext): Promise<UnsentOrderHealth[]> {
        const { unsent: rule } = await this.attentionRules.rules(ctx);
        const rows = await ctxQueryBounded<{
            kind: 'failed' | 'waiting';
            count: number;
            stuck: number;
            oldestAt: Date | null;
        }>(
            this.connection,
            ctx,
            `
            SELECT kind, COUNT(*)::int AS count,
                   COUNT(*) FILTER (WHERE since < (now() AT TIME ZONE 'UTC') - make_interval(mins => limit_minutes))::int AS stuck,
                   MIN(since) AS "oldestAt"
              FROM (
                SELECT CASE WHEN o."customFieldsReservationstate" = 'FAILED' THEN 'failed' ELSE 'waiting' END AS kind,
                       CASE WHEN o."customFieldsReservationstate" = 'FAILED'
                            THEN COALESCE(o."customFieldsReservationfailedat", o."orderPlacedAt")
                            ELSE o."orderPlacedAt" END AS since,
                       CASE WHEN o."customFieldsReservationstate" = 'FAILED' THEN $1::int ELSE $2::int END AS limit_minutes
                  FROM "order" o
                 WHERE o."customFieldsReservationstate" IN ('FAILED', 'AWAITING_CONFIRMATION')
                   AND NOT o."customFieldsIsexternal" AND o."orderPlacedAt" IS NOT NULL
                   AND o.state NOT IN ('AddingItems', 'Cancelled')
                   AND NOT EXISTS (SELECT 1 FROM integration_outbox x
                                    WHERE x.event_type = 'order.confirmed' AND x.payload ->> 'orderId' = o.id::text)
              ) t GROUP BY kind
            `,
            [rule.failedOlderThanMinutes, rule.waitingOlderThanMinutes],
        );
        return (['failed', 'waiting'] as const).map(kind => {
            const row = rows.find(r => r.kind === kind);
            return {
                kind,
                count: row?.count ?? 0,
                stuck: row?.stuck ?? 0,
                oldestAt: row?.oldestAt ?? null,
                attention: (row?.stuck ?? 0) > 0,
            };
        });
    }
}
