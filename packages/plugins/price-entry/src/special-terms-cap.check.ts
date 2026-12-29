import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { Finding, ManagerActionSubject } from '@mivend/plugin-checks';
import { capProblems } from 'shared';
import type { CapSubject, SpecialTermsCaps } from 'shared';

export const SPECIAL_TERMS_CAP_CHECK_CODE = 'manager.special-terms-cap-exceeded';

export interface SpecialTermsCapParams extends CapSubject {
    caps: SpecialTermsCaps;
}

// The numbers are special_terms_limit rows; `block` (the default) refuses the filing and the draft, a policy row may soften it.
@Injectable()
export class SpecialTermsCapCheck implements OnModuleInit {
    constructor(private registry: CheckRegistry) {}

    onModuleInit(): void {
        this.registry.registerCheck<ManagerActionSubject<SpecialTermsCapParams>>({
            code: SPECIAL_TERMS_CAP_CHECK_CODE,
            subjectType: MANAGER_SUBJECT_TYPE,
            stages: [MANAGER_STAGES.fileSpecialTerms],
            description:
                'Special terms ask for a percent above the cap of their commitment level, or run longer than the maximum term',
            defaultConsequence: 'block',
            evaluate: subject => this.evaluate(subject),
        });
    }

    evaluate(subject: ManagerActionSubject<SpecialTermsCapParams>): Finding[] {
        const { caps, ...terms } = subject.params;
        // Another check of the same stage asks with its own params.
        if (!caps) return [];
        return capProblems(terms, caps).map(problem => ({
            severity: 'error' as const,
            facts: {
                kind: problem.kind,
                cap: problem.cap,
                ...(terms.commitmentLevel && { level: terms.commitmentLevel }),
            },
            messageKey: `manager.special-terms-cap-exceeded.${problem.kind}`,
        }));
    }
}
