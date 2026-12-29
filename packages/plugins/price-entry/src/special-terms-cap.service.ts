import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ChecksService, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ManagerActionSubject } from '@mivend/plugin-checks';
import { capProblems } from 'shared';
import type { CapSubject } from 'shared';

import { benefitTypeOf } from './discount-benefit';
import type { DiscountGrantDraftInput, DiscountGrantInput } from './discount-grant.types';
import { SPECIAL_TERMS_CAP_CHECK_CODE } from './special-terms-cap.check';
import type { SpecialTermsCapParams } from './special-terms-cap.check';
import { topStepPercent } from './special-terms-validation';
import { SpecialTermsLimitService } from './special-terms-limit.service';

// The client reads the number after the colon (`specialTerms.PERCENT_ABOVE_CAP:5`) and says it in its own language.
export const CAP_ERROR_CODES = {
    percent: 'specialTerms.PERCENT_ABOVE_CAP',
    duration: 'specialTerms.TERM_ABOVE_MAXIMUM',
} as const;

@Injectable()
export class SpecialTermsCapService {
    constructor(
        private readonly accessScope: AccessScopeService,
        private readonly checks: ChecksService,
        private readonly limits: SpecialTermsLimitService,
    ) {}

    // A draft may be incomplete: what is filled is judged, a fixed price waits for the filing (its percent needs the price list).
    async assertDraftWithinCaps(
        ctx: RequestContext,
        input: DiscountGrantDraftInput,
    ): Promise<void> {
        await this.assertWithinCaps(ctx, {
            commitmentLevel: input.commitmentLevel,
            percent:
                benefitTypeOf(input) === 'fixed-price'
                    ? null
                    : (input.percent ?? topStepPercent(input.ladder)),
            validFrom: input.validFrom,
            validTo: input.validTo,
        });
    }

    async assertFilingWithinCaps(
        ctx: RequestContext,
        input: DiscountGrantInput,
        approvalPercent: number | null,
    ): Promise<void> {
        await this.assertWithinCaps(ctx, {
            commitmentLevel: input.commitmentLevel,
            percent: approvalPercent ?? input.percent,
            validFrom: input.validFrom,
            validTo: input.validTo,
        });
    }

    // The consequence is the policy of the cap check: `block` refuses, anything softer lets the terms through.
    async assertWithinCaps(ctx: RequestContext, terms: CapSubject): Promise<void> {
        const caps = await this.limits.caps(ctx);
        if (capProblems(terms, caps).length === 0) return;
        const actor = await this.accessScope.getActorIdentity(ctx);
        const subject: ManagerActionSubject<SpecialTermsCapParams> = {
            ...actor,
            params: { ...terms, caps },
        };
        const { findings } = await this.checks.evaluate(
            ctx,
            MANAGER_SUBJECT_TYPE,
            subject,
            MANAGER_STAGES.fileSpecialTerms,
        );
        const refusal = findings.find(
            f => f.checkCode === SPECIAL_TERMS_CAP_CHECK_CODE && f.consequence === 'block',
        );
        if (!refusal) return;
        const kind = refusal.facts.kind === 'duration' ? 'duration' : 'percent';
        throw new UserInputError(`${CAP_ERROR_CODES[kind]}:${refusal.facts.cap}`);
    }
}
