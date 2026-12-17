import type { LevelViolationCode } from './partner-credit-levels';

export type PartnerCreditViolationCode =
    | 'PARTNER_AMOUNT_BELOW_POOLS'
    | 'PARTNER_TERM_BELOW_COUNTERPARTY'
    | LevelViolationCode;

export interface PartnerCreditState {
    partnerId: number;
    amountMinor: number | null;
    termDays: number | null;
    poolsMinor: number;
    maxCounterpartyDays: number;
}

export interface PartnerCreditRequest {
    amountMinor?: number;
    termDays?: number;
}

export interface PartnerCreditViolation {
    code: PartnerCreditViolationCode;
    figure: 'amount' | 'days';
    exceededBy: number;
    message: string;
}

const LOWER_FIRST = 'lower the counterparty limits first';

// A figure is judged when the request lowers it or sets it for the first time; raising never breaks the level below.
export function evaluatePartnerCreditChange(
    state: PartnerCreditState,
    request: PartnerCreditRequest,
): PartnerCreditViolation[] {
    const out: PartnerCreditViolation[] = [];
    const { amountMinor, termDays } = request;
    if (
        amountMinor !== undefined &&
        (state.amountMinor === null || amountMinor < state.amountMinor)
    ) {
        const short = state.poolsMinor - amountMinor;
        if (short > 0) {
            out.push({
                code: 'PARTNER_AMOUNT_BELOW_POOLS',
                figure: 'amount',
                exceededBy: short / 100,
                message: `The partner amount would be below the sum of the counterparty limits by ${short / 100}; ${LOWER_FIRST}`,
            });
        }
    }
    if (termDays !== undefined && (state.termDays === null || termDays < state.termDays)) {
        const short = state.maxCounterpartyDays - termDays;
        if (short > 0) {
            out.push({
                code: 'PARTNER_TERM_BELOW_COUNTERPARTY',
                figure: 'days',
                exceededBy: short,
                message: `The partner term would be below the largest counterparty term by ${short} days; ${LOWER_FIRST}`,
            });
        }
    }
    return out;
}
