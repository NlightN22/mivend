import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import { RebateSettlementCreatedEvent } from '@mivend/plugin-rebate';
import { subscribeAndLog } from 'shared';

import { lockKeyOf } from './outbound-event-types';
import { OutboundGateway } from './outbound-gateway';
import { RebateSettlementReadyBuilder } from './rebate-settlement-ready.builder';
import { ERP_INTEGRATION_PLUGIN_OPTIONS } from './types';
import type { ErpIntegrationPluginOptions } from './types';

// Reacts after the settlement committed; a lost event is re-published by the scheduled run for settlements still not sent.
@Injectable()
export class RebateSettlementReadyListener implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly gateway: OutboundGateway,
        private readonly builder: RebateSettlementReadyBuilder,
        @Inject(ERP_INTEGRATION_PLUGIN_OPTIONS)
        private readonly options: ErpIntegrationPluginOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            RebateSettlementCreatedEvent,
            event => this.enqueue(event),
            RebateSettlementReadyListener.name,
        );
    }

    private async enqueue(event: RebateSettlementCreatedEvent): Promise<void> {
        const subject = { settlementUuid: event.settlementUuid };
        await this.gateway.enqueue(event.ctx, {
            eventType: 'rebate-settlement.ready',
            subject,
            lockKey: lockKeyOf('rebate-settlement.ready', subject),
            build: txCtx => this.builder.build(txCtx, event.settlementUuid),
        });
    }
}
