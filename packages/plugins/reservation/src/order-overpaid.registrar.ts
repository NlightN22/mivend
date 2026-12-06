import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry } from '@mivend/plugin-checks';

import type { OrderCheckSubject } from './order-check-subject';
import { ORDER_SUBJECT_TYPE } from './order-check-subject';
import { ORDER_OVERPAID, evaluateOrderOverpaid } from './order-overpaid.check';

// Informs only: the money is already received, so the default is `warn` and no stage gates on it.
@Injectable()
export class OrderOverpaidRegistrar implements OnModuleInit {
    constructor(private registry: CheckRegistry) {}

    onModuleInit(): void {
        this.registry.registerCheck<OrderCheckSubject>({
            code: ORDER_OVERPAID,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: ['on-edit'],
            description: 'The ERP-reported paid amount is above the order total.',
            defaultConsequence: 'warn',
            evaluate: subject => evaluateOrderOverpaid(subject),
        });
    }
}
