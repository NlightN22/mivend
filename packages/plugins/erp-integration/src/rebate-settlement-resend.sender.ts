import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { RebateSettlementResendPort } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { lockKeyOf } from './outbound-event-types';
import { OutboundGateway, outboundNoop, outboundSend } from './outbound-gateway';
import { ERP_INTEGRATION_PLUGIN_OPTIONS } from './types';
import type { ErpIntegrationPluginOptions } from './types';

// Copies the last `ready` event instead of rebuilding it: the data must stay what the ERP already saw.
@Injectable()
export class RebateSettlementResendSender implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly gateway: OutboundGateway,
        private readonly port: RebateSettlementResendPort,
        @Inject(ERP_INTEGRATION_PLUGIN_OPTIONS)
        private readonly options: ErpIntegrationPluginOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ requeue: (ctx, uuid) => this.requeue(ctx, uuid) });
    }

    async requeue(ctx: RequestContext, settlementUuid: string): Promise<boolean> {
        const subject = { settlementUuid };
        const outcome = await this.gateway.enqueue(ctx, {
            eventType: 'rebate-settlement.ready',
            subject,
            lockKey: lockKeyOf('rebate-settlement.ready', subject),
            build: async txCtx => {
                const [last] = await ctxQuery<Array<{ payload: Record<string, unknown> }>>(
                    this.connection,
                    txCtx,
                    `SELECT payload FROM integration_outbox WHERE event_type = 'rebate-settlement.ready'
                       AND payload ->> 'settlementUuid' = $1 AND status IN ('pending', 'published', 'failed')
                      ORDER BY id DESC LIMIT 1`,
                    [settlementUuid],
                );
                if (!last) return outboundNoop('no ready event was ever queued for the settlement');
                const eventId = randomUUID();
                return outboundSend([{ eventId, payload: { ...last.payload, eventId } }]);
            },
        });
        return outcome === 'queued';
    }
}
