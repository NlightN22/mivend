import { describe, expect, it, vi } from 'vitest';
import { MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { CheckRegistry } from '@mivend/plugin-checks';

import {
    SPECIAL_TERMS_COMMITMENT_CHECK_CODE,
    SpecialTermsCommitmentCheck,
} from '../../special-terms-commitment.check';

const subject = (hasCommitmentLink: boolean) => ({
    roleCodes: ['manager'],
    branchId: null,
    params: { hasCommitmentLink },
});

describe('SpecialTermsCommitmentCheck', () => {
    it('ignores the params of another check of the same stage', () => {
        const check = new SpecialTermsCommitmentCheck({} as unknown as CheckRegistry);
        expect(
            check.evaluate({
                roleCodes: [],
                branchId: null,
                params: { caps: {}, commitmentLevel: 'own' },
            } as never),
        ).toEqual([]);
    });

    it('registers a warning-by-default check for the filing stage of the manager subject', () => {
        const registerCheck = vi.fn();
        new SpecialTermsCommitmentCheck({
            registerCheck,
        } as unknown as CheckRegistry).onModuleInit();
        expect(registerCheck).toHaveBeenCalledWith(
            expect.objectContaining({
                code: SPECIAL_TERMS_COMMITMENT_CHECK_CODE,
                subjectType: MANAGER_SUBJECT_TYPE,
                stages: [MANAGER_STAGES.fileSpecialTerms],
                defaultConsequence: 'warn',
            }),
        );
    });

    it('flags terms without a commitment link and passes terms with one', () => {
        const check = new SpecialTermsCommitmentCheck({} as CheckRegistry);
        expect(check.evaluate(subject(false))).toHaveLength(1);
        expect(check.evaluate(subject(true))).toEqual([]);
    });
});
