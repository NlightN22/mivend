import { Injectable, OnModuleInit } from '@nestjs/common';
import { ShortReservationRepricer } from '@mivend/plugin-reservation';

import { PriceDecisionTraceService } from './price-decision-trace.service';

// The stored decisions are what a placed order shows, so a reprice writes a new set in its transaction.
@Injectable()
export class OrderRepricedTraceRegistrar implements OnModuleInit {
    constructor(
        private repricer: ShortReservationRepricer,
        private traces: PriceDecisionTraceService,
    ) {}

    onModuleInit(): void {
        this.repricer.onRepriced((ctx, orderId) => this.traces.capture(ctx, orderId));
    }
}
