import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry } from '@mivend/plugin-checks';
import { ORDER_SUBJECT_TYPE } from '@mivend/plugin-reservation';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import {
    CONTRACT_WITH_STORAGE_ORGANIZATION,
    evaluateContractWithStorageOrganization,
} from './contract-with-storage-organization.check';
import { OrderCheckDataService } from './order-check-data.service';
import { ORGANIZATION_STOCK, evaluateOrganizationStock } from './organization-stock.check';

const STAGES = ['checkout', 'pre-reserve', 'pre-send-to-erp', 'on-edit'];

// Rule text: docs/order-contracts.md "ERP-mandated order controls (#237)". Default consequence is `warn`.
@Injectable()
export class OrderCheckProvidersRegistrar implements OnModuleInit {
    constructor(
        private registry: CheckRegistry,
        private data: OrderCheckDataService,
    ) {}

    onModuleInit(): void {
        this.registry.registerCheck<OrderCheckSubject>({
            code: CONTRACT_WITH_STORAGE_ORGANIZATION,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: STAGES,
            hard: true,
            description:
                'ERP requirement: the buyer needs an active customer contract with the organization that sells the order line.',
            evaluate: async (subject, { ctx }) =>
                evaluateContractWithStorageOrganization(
                    subject,
                    await this.data.load(ctx, subject),
                ),
        });
        this.registry.registerCheck<OrderCheckSubject>({
            code: ORGANIZATION_STOCK,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: STAGES,
            hard: true,
            description:
                'ERP requirement: the organization that sells the order line must hold the ordered quantity.',
            evaluate: async (subject, { ctx }) =>
                evaluateOrganizationStock(subject, await this.data.load(ctx, subject)),
        });
    }
}
