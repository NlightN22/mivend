import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry } from '@mivend/plugin-checks';

import { ORDER_SUBJECT_TYPE } from './order-check-subject';
import type { OrderCheckSubject } from './order-check-subject';
import {
    ERP_BUYER_COUNTERPARTY_MISSING,
    evaluateBuyerCounterpartyMissing,
} from './order-buyer-counterparty.check';

// Send stage only: the umbrella export-data check judges the warehouse by a subject fact that can
// differ from the send builder's, the buyer counterparty is read by the same call.
@Injectable()
export class OrderBuyerCounterpartyRegistrar implements OnModuleInit {
    constructor(private registry: CheckRegistry) {}

    onModuleInit(): void {
        this.registry.registerCheck<OrderCheckSubject>({
            code: ERP_BUYER_COUNTERPARTY_MISSING,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: ['pre-send-to-erp'],
            hard: true,
            description: 'The ERP order needs the buyer to have a counterparty.',
            stageDefaults: { 'pre-send-to-erp': 'hold' },
            evaluate: subject => evaluateBuyerCounterpartyMissing(subject),
        });
    }
}
