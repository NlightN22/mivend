import { UserInputError } from '@vendure/core';
import { COMMITMENT_LEVELS } from 'shared';

import { fundingIssues, MAX_LADDER_STEPS } from '@mivend/plugin-rebate';

import { assertBenefitPercent, benefitTypeOf, DEFAULT_BENEFIT } from './discount-benefit';
import { validateMechanic } from './marketing-activity-validate';
import { COMMITMENT_MISS_ACTIONS } from './discount-grant.types';
import type { DiscountGrantDraftInput, DiscountGrantInput } from './discount-grant.types';

export const MAX_TITLE_LENGTH = 200;
export const MAX_COMMITMENT_REASON_LENGTH = 500;

export interface SpecialTermsRules {
    // A new filing needs a period that has not ended; the dev seed also stores past periods.
    requireOpenPeriod: boolean;
    requireCommitment: boolean;
    // Special terms (not a promotion for everyone) carry a commitment level that matches their commitment link.
    requireLevel: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const LADDER_NEEDS_DISCOUNT = 'Only a discount can have a weight or amount threshold';

// Terms with steps carry the top step as their percent (a copy of it is tolerated), so every check reads the highest step.
export function withTopStepPercent(input: DiscountGrantInput): DiscountGrantInput {
    if (!input.ladder) return input;
    if (benefitTypeOf(input) !== DEFAULT_BENEFIT) throw new UserInputError(LADDER_NEEDS_DISCOUNT);
    const { percent, ladder } = validateMechanic(null, input.ladder);
    if (input.percent && input.percent !== percent) {
        throw new UserInputError('Give either a discount percent or threshold steps, not both');
    }
    return { ...input, percent, ladder };
}

export function topStepPercent(ladder: DiscountGrantDraftInput['ladder']): number | null {
    const steps = ladder?.steps ?? [];
    return steps.length > 0 ? Math.max(...steps.map(step => step.percent ?? 0)) : null;
}

export function validateSpecialTerms(
    input: DiscountGrantInput,
    rules: SpecialTermsRules,
    now: Date = new Date(),
): void {
    if (!input.priceTypeCode?.trim()) {
        throw new UserInputError('A price type is required');
    }
    const type = benefitTypeOf(input);
    if (type !== 'fixed-price') assertBenefitPercent(type, input.percent);
    const validFrom = new Date(input.validFrom);
    const validTo = new Date(input.validTo);
    if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validTo.getTime())) {
        throw new UserInputError('The period needs a start and an end date');
    }
    if (validTo.getTime() < validFrom.getTime()) {
        throw new UserInputError('The period ends before it starts');
    }
    if (rules.requireOpenPeriod && validTo.getTime() < now.getTime() - DAY_MS) {
        throw new UserInputError('The period has already ended');
    }
    if (!input.justification?.trim()) {
        throw new UserInputError('A justification is required');
    }
    assertTexts(input);
    const reason = input.commitmentExceptionReason?.trim();
    if (rules.requireCommitment && !input.contractCommitmentId && !reason) {
        throw new UserInputError('The terms need a commitment link or a reason for the exception');
    }
    if (rules.requireLevel) assertLevel(input);
}

function assertLevel(input: DiscountGrantInput): void {
    const level = input.commitmentLevel;
    if (!level) throw new UserInputError('specialTerms.COMMITMENT_LEVEL_REQUIRED');
    if (level === 'none' && input.contractCommitmentId) {
        throw new UserInputError('specialTerms.COMMITMENT_LEVEL_NONE_WITH_LINK');
    }
    if (level === 'customer-signed' && !input.contractCommitmentId) {
        throw new UserInputError('specialTerms.COMMITMENT_LEVEL_SIGNED_NEEDS_LINK');
    }
}

function assertTexts(input: DiscountGrantDraftInput): void {
    const title = input.title?.trim();
    if (title && title.length > MAX_TITLE_LENGTH) {
        throw new UserInputError(`The title is at most ${MAX_TITLE_LENGTH} characters`);
    }
    const reason = input.commitmentExceptionReason?.trim();
    if (reason && reason.length > MAX_COMMITMENT_REASON_LENGTH) {
        throw new UserInputError(
            `The commitment exception reason is at most ${MAX_COMMITMENT_REASON_LENGTH} characters`,
        );
    }
    if (input.commitmentLevel && !COMMITMENT_LEVELS.includes(input.commitmentLevel)) {
        throw new UserInputError('Unknown commitment level');
    }
    const action = input.commitmentMissAction;
    if (action && !COMMITMENT_MISS_ACTIONS.includes(action)) {
        throw new UserInputError('Unknown action for a missed commitment');
    }
    if (fundingIssues(input).length > 0) throw new UserInputError('specialTerms.FUNDING_INVALID');
    if (input.contractCommitmentId && reason) {
        throw new UserInputError('A commitment link and an exception reason exclude each other');
    }
}

// A draft may be incomplete but never holds a value that could not be sent.
export function validateDraft(input: DiscountGrantDraftInput): void {
    const type = benefitTypeOf(input);
    if (input.ladder) assertDraftLadder(input);
    if (input.percent != null && type !== 'fixed-price') {
        assertBenefitPercent(type, input.percent);
    }
    const validFrom = input.validFrom ? new Date(input.validFrom) : null;
    const validTo = input.validTo ? new Date(input.validTo) : null;
    if ([validFrom, validTo].some(date => date && Number.isNaN(date.getTime()))) {
        throw new UserInputError('The period holds an invalid date');
    }
    if (validFrom && validTo && validTo.getTime() < validFrom.getTime()) {
        throw new UserInputError('The period ends before it starts');
    }
    assertTexts(input);
}

// Steps may be unfinished in a draft; what could never be sent is refused.
function assertDraftLadder(input: DiscountGrantDraftInput): void {
    if (benefitTypeOf(input) !== DEFAULT_BENEFIT) throw new UserInputError(LADDER_NEEDS_DISCOUNT);
    if (input.percent) {
        throw new UserInputError('Give either a discount percent or threshold steps, not both');
    }
    const { metric, steps } = input.ladder!;
    if ((metric !== 'weight' && metric !== 'amount') || steps.length > MAX_LADDER_STEPS) {
        throw new UserInputError('ladder.INVALID METRIC,STEP_COUNT');
    }
}
