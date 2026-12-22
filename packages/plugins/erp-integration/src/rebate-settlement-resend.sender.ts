import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { RebateSettlementResendPort } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { lockKeyOf } from './outbound-event-types';
import { OutboundGateway, outboundNoop, outboundSend } from './outbound-gateway';
import { ERP_INTEGRATION_PLUGIN_OPTIONS } from './types';
import type { ErpIntegrationPluginOptions } from './types';

// Copies the last set (lines chunks and header) instead of rebuilding it: the data must stay what the ERP already saw.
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
                const rows = await ctxQuery<Array<{ payload: Record<string, unknown> }>>(
                    this.connection,
                    txCtx,
                    `SELECT payload FROM integration_outbox WHERE event_type = 'rebate-settlement.ready'
                       AND (payload ->> 'settlementUuid' = $1 OR payload ->> 'parentSettlementUuid' = $1)
                       AND status IN ('pending', 'published', 'failed')
                      ORDER BY id DESC LIMIT 1000`,
                    [settlementUuid],
                );
                const byDocument = new Map<string, Array<Record<string, unknown>>>();
                for (const { payload } of rows) {
                    const key = String(payload.settlementUuid);
                    byDocument.set(key, [...(byDocument.get(key) ?? []), payload]);
                }
                // A part the ERP already took or posted stays as it is; only the refused ones are sent again.
                const done = await ctxQuery<Array<{ uuid: string }>>(
                    this.connection,
                    txCtx,
                    `SELECT uuid FROM rebate_settlement_part WHERE "settlementUuid" = $1 AND "erpTransferStatus" IN ('accepted', 'posted') LIMIT 1000`,
                    [settlementUuid],
                );
                for (const part of done) byDocument.delete(part.uuid);
                const set = [...byDocument.values()].flatMap(payloads => lastSet(payloads));
                if (set.length === 0)
                    return outboundNoop('no ready event was ever queued for the settlement');
                return outboundSend(
                    set.map(payload => {
                        const eventId = randomUUID();
                        return { eventId, payload: { ...payload, eventId } };
                    }),
                );
            },
        });
        return outcome === 'queued';
    }
}

// Newest first in; the last header and the chunks queued before it, oldest first out.
function lastSet(newestFirst: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    const header = newestFirst.findIndex(p => p.type !== 'lines');
    if (header < 0) return [];
    const set = [newestFirst[header]];
    for (const payload of newestFirst.slice(header + 1)) {
        if (payload.type !== 'lines') break;
        set.unshift(payload);
        if (payload.chunkIndex === 0) break;
    }
    return set;
}
