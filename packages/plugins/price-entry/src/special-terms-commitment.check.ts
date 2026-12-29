import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { Finding, ManagerActionSubject } from '@mivend/plugin-checks';

export const SPECIAL_TERMS_COMMITMENT_CHECK_CODE = 'manager.special-terms-commitment-required';

export interface SpecialTermsFilingParams {
    hasCommitmentLink: boolean;
}

// Terms are given against a contract commitment; default `warn` accepts a filing without a link when it carries a reason; a policy row sets `block` to refuse it.
@Injectable()
export class SpecialTermsCommitmentCheck implements OnModuleInit {
    constructor(private registry: CheckRegistry) {}

    onModuleInit(): void {
        this.registry.registerCheck<ManagerActionSubject<SpecialTermsFilingParams>>({
            code: SPECIAL_TERMS_COMMITMENT_CHECK_CODE,
            subjectType: MANAGER_SUBJECT_TYPE,
            stages: [MANAGER_STAGES.fileSpecialTerms],
            description:
                'Special commercial terms are filed without a link to a contract commitment',
            defaultConsequence: 'warn',
            evaluate: subject => this.evaluate(subject),
        });
    }

    evaluate(subject: ManagerActionSubject<SpecialTermsFilingParams>): Finding[] {
        // Another check of the same stage asks with its own params.
        if (typeof subject.params.hasCommitmentLink !== 'boolean') return [];
        if (subject.params.hasCommitmentLink) return [];
        return [
            {
                severity: 'error',
                facts: {},
                messageKey: 'manager.special-terms-commitment-required.missing',
            },
        ];
    }
}
