import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry } from '@mivend/plugin-checks';
import { ORDER_SUBJECT_TYPE } from '@mivend/plugin-reservation';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import {
    CONTRACT_WITH_STORAGE_ORGANIZATION,
    evaluateContractWithStorageOrganization,
} from './contract-with-storage-organization.check';
import {
    CONTRACT_SIGNED_COPY_REQUIRED,
    evaluateContractSignedCopy,
} from './contract-signed-copy.check';
import { OrderCheckDataService } from './order-check-data.service';
import {
    ORDER_DATE_IN_CONTRACT_TERM,
    evaluateOrderDateInContractTerm,
} from './order-date-in-contract-term.check';
import { ORGANIZATION_STOCK, evaluateOrganizationStock } from './organization-stock.check';

const STAGES = ['checkout', 'pre-reserve', 'pre-send-to-erp', 'on-edit'];

// Rule text: docs/order-contracts.md "ERP-mandated order controls (#237)".
// A missing contract holds the manager stages (owner, #437); the customer is never stopped at checkout.
const CONTRACT_STAGE_DEFAULTS = {
    checkout: 'warn',
    'pre-reserve': 'hold',
    'pre-send-to-erp': 'hold',
    'on-edit': 'warn',
} as const;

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
            description:
                'ERP requirement: the buyer needs an active customer contract with the organization that sells the order line.',
            stageDefaults: CONTRACT_STAGE_DEFAULTS,
            evaluate: async (subject, { ctx }) =>
                evaluateContractWithStorageOrganization(
                    subject,
                    await this.data.load(ctx, subject),
                ),
        });
        this.registry.registerCheck<OrderCheckSubject>({
            code: CONTRACT_SIGNED_COPY_REQUIRED,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: STAGES,
            description:
                'The contract of the order needs a signed copy confirmed by staff (off until a policy turns it on, #548).',
            stageDefaults: CONTRACT_STAGE_DEFAULTS,
            defaultEnabled: false,
            evaluate: async (subject, { ctx }) =>
                evaluateContractSignedCopy(subject, await this.data.load(ctx, subject)),
        });
        this.registry.registerCheck<OrderCheckSubject>({
            code: ORDER_DATE_IN_CONTRACT_TERM,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: STAGES,
            description:
                'The order date must lie inside the term of the customer contract with the organization that sells the order line.',
            evaluate: async (subject, { ctx }) =>
                evaluateOrderDateInContractTerm(subject, await this.data.load(ctx, subject)),
        });
        this.registry.registerCheck<OrderCheckSubject>({
            code: ORGANIZATION_STOCK,
            subjectType: ORDER_SUBJECT_TYPE,
            stages: STAGES,
            description:
                'ERP requirement: the organization that sells the order line must hold the ordered quantity.',
            evaluate: async (subject, { ctx }) =>
                evaluateOrganizationStock(subject, await this.data.load(ctx, subject)),
        });
    }
}
