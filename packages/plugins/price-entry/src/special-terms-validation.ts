import { UserInputError } from '@vendure/core';

import type { DiscountGrantInput } from './discount-grant.types';

export const MAX_TITLE_LENGTH = 200;
export const MAX_COMMITMENT_REASON_LENGTH = 500;

export interface SpecialTermsRules {
    // A new filing needs a period that has not ended; the dev seed also stores past periods.
    requireOpenPeriod: boolean;
    requireCommitment: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function validateSpecialTerms(
    input: DiscountGrantInput,
    rules: SpecialTermsRules,
    now: Date = new Date(),
): void {
    if (!(input.percent > 0 && input.percent <= 100)) {
        throw new UserInputError('The percent must be above 0 and at most 100');
    }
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
    if (input.contractCommitmentId && reason) {
        throw new UserInputError('A commitment link and an exception reason exclude each other');
    }
    if (rules.requireCommitment && !input.contractCommitmentId && !reason) {
        throw new UserInputError('The terms need a commitment link or a reason for the exception');
    }
}
