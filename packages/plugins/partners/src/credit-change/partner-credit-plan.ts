import { UserInputError } from '@vendure/core';

import type { PartnerCreditChangeLine } from '../entities/partner-credit-change-request.entity';
import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import type { PartnerCreditContractLineInput } from './partner-credit-lines-plan';
import { evaluatePartnerCreditChange } from './partner-credit-caps';
import type { PartnerCreditState, PartnerCreditViolation } from './partner-credit-caps';

export const MAX_TERM_DAYS = 36_500;
const AMOUNT_FORMAT = /^[0-9]{1,15}(\.[0-9]{1,2})?$/;

export interface PartnerCreditChangeInput {
    partnerId: string;
    requestedAmount?: string | null;
    requestedTermDays?: number | null;
    contractLines?: PartnerCreditContractLineInput[] | null;
    justification?: string | null;
}

export interface PartnerCreditPlan {
    currency: string;
    currentAmount: string | null;
    requestedAmount: string | null;
    currentTermDays: number | null;
    requestedTermDays: number | null;
    lines: PartnerCreditChangeLine[];
    violations: PartnerCreditViolation[];
}

const minorOf = (value: string): number => Math.round(Number(value) * 100);

// A figure left out keeps its stored value; a first figure may be set, an existing one is never cleared.
export function buildPartnerCreditPlan(
    state: PartnerCreditState,
    stored: { amount: string | null; termDays: number | null },
    input: PartnerCreditChangeInput,
    currency: string,
    withLines = false,
): PartnerCreditPlan {
    const amount = input.requestedAmount ?? null;
    const days = input.requestedTermDays ?? null;
    if (amount === null && days === null && !withLines) {
        throw new UserInputError('Request an amount or a term');
    }
    if (amount !== null && !AMOUNT_FORMAT.test(amount)) {
        throw new UserInputError('The amount must be non-negative with up to 2 decimals');
    }
    if (days !== null && !(Number.isInteger(days) && days >= 0 && days <= MAX_TERM_DAYS)) {
        throw new UserInputError(
            `The term must be a whole number of days from 0 to ${MAX_TERM_DAYS}`,
        );
    }
    const requestedAmount = amount === null ? stored.amount : Number(amount).toFixed(2);
    const requestedTermDays = days ?? stored.termDays;
    const amountChanged =
        amount !== null &&
        (stored.amount === null || minorOf(amount) !== parseLimitMinor(stored.amount));
    const termChanged = days !== null && days !== stored.termDays;
    if (!amountChanged && !termChanged && !withLines) {
        throw new UserInputError('The request changes nothing');
    }
    // The approvals contract sends an absent figure as 0 and refuses a request whose sent figures are equal.
    const sentChanged =
        minorOf(requestedAmount ?? '0') !== parseLimitMinor(stored.amount) ||
        (requestedTermDays ?? 0) !== (stored.termDays ?? 0);
    if (!sentChanged && !withLines) throw new UserInputError('The request changes nothing');
    const violations = withLines
        ? []
        : evaluatePartnerCreditChange(state, {
              ...(amountChanged && amount !== null && { amountMinor: minorOf(amount) }),
              ...(termChanged && days !== null && { termDays: days }),
          });
    return {
        currency,
        currentAmount: stored.amount,
        requestedAmount,
        currentTermDays: stored.termDays,
        requestedTermDays,
        lines: [],
        violations,
    };
}
