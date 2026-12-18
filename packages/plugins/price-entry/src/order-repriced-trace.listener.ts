import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import { OrderRepricedEvent } from '@mivend/plugin-reservation';
import { subscribeAndLog } from 'shared';

import { PriceDecisionTraceService } from './price-decision-trace.service';

// The stored decisions are what a placed order shows, so a reprice writes a new set.
@Injectable()
export class OrderRepricedTraceListener implements OnApplicationBootstrap {
    constructor(
        private eventBus: EventBus,
        private traces: PriceDecisionTraceService,
    ) {}

    onApplicationBootstrap(): void {
        subscribeAndLog(
            this.eventBus,
            OrderRepricedEvent,
            event => this.traces.capture(event.ctx, event.orderId),
            OrderRepricedTraceListener.name,
        );
    }
}
