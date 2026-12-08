import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { Finding, ManagerActionSubject } from '@mivend/plugin-checks';

export const LINE_NO_PRICE_CHECK_CODE = 'manager.line-without-customer-price';
export const LINE_NO_ORGANIZATION_CHECK_CODE = 'manager.line-without-organization';

export interface StaffLineAddParams {
    sku: string;
    hasCustomerPrice: boolean;
    hasOrganization: boolean;
}

// Staff add or quote of an article (#320): facts only, the refusal is the policy consequence (default block).
@Injectable()
export class StaffLineAddChecks implements OnModuleInit {
    constructor(private registry: CheckRegistry) {}

    onModuleInit(): void {
        this.registry.registerCheck<ManagerActionSubject<StaffLineAddParams>>({
            code: LINE_NO_PRICE_CHECK_CODE,
            subjectType: MANAGER_SUBJECT_TYPE,
            stages: [MANAGER_STAGES.addLine],
            description: 'The article has no price for this customer',
            defaultConsequence: 'block',
            evaluate: subject =>
                subject.params.hasCustomerPrice
                    ? []
                    : [finding(subject.params.sku, 'manager.line-without-customer-price.missing')],
        });
        this.registry.registerCheck<ManagerActionSubject<StaffLineAddParams>>({
            code: LINE_NO_ORGANIZATION_CHECK_CODE,
            subjectType: MANAGER_SUBJECT_TYPE,
            stages: [MANAGER_STAGES.addLine],
            description: 'The article has no seller organization',
            defaultConsequence: 'block',
            evaluate: subject =>
                subject.params.hasOrganization
                    ? []
                    : [finding(subject.params.sku, 'manager.line-without-organization.missing')],
        });
    }
}

function finding(sku: string, messageKey: string): Finding {
    return { severity: 'error', facts: { sku }, messageKey };
}
