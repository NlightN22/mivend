import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import { evaluatePartnerCreditChange } from './partner-credit-caps';
import type { PartnerCreditState } from './partner-credit-caps';
import type {
    PartnerCreditChangePayload,
    PartnerCreditStaleCode,
    PartnerCreditStaleFact,
} from '../entities/partner-credit-change-request.entity';

export interface PartnerCreditStaleOutcome {
    code: PartnerCreditStaleCode;
    text: string;
    facts: PartnerCreditStaleFact[];
}

const sameAmount = (stored: string | null, baseline: string | null): boolean =>
    stored === null || baseline === null
        ? stored === baseline
        : parseLimitMinor(stored) === parseLimitMinor(baseline);

// Judges an approved request against the values stored now: a retired partner, a figure written since the request, or a level below that now breaks the figure.
export function partnerCreditStaleReason(
    partner: {
        status: string;
        retiredIntoPartnerId: number | null;
        creditLimitAmount: string | null;
    },
    state: PartnerCreditState,
    payload: PartnerCreditChangePayload,
): PartnerCreditStaleOutcome | null {
    if (partner.status !== 'active' || partner.retiredIntoPartnerId !== null) {
        return { code: 'PARTNER_RETIRED', text: 'The partner is no longer active', facts: [] };
    }
    const amountChanged = payload.requestedAmount !== payload.currentAmount;
    const termChanged = payload.requestedTermDays !== payload.currentTermDays;
    if (amountChanged && !sameAmount(partner.creditLimitAmount, payload.currentAmount)) {
        return {
            code: 'BASELINE_CHANGED',
            text: 'The partner amount changed since the request',
            facts: [{ figure: 'amount' }],
        };
    }
    if (termChanged && state.termDays !== payload.currentTermDays) {
        return {
            code: 'BASELINE_CHANGED',
            text: 'The partner term changed since the request',
            facts: [{ figure: 'days' }],
        };
    }
    if (payload.lines?.length) return null;
    const violations = evaluatePartnerCreditChange(state, {
        ...(amountChanged &&
            payload.requestedAmount !== null && {
                amountMinor: parseLimitMinor(payload.requestedAmount),
            }),
        ...(termChanged &&
            payload.requestedTermDays !== null && { termDays: payload.requestedTermDays }),
    });
    if (violations.length === 0) return null;
    return {
        code: 'CAP_EXCEEDED',
        text: violations.map(v => v.message).join('; '),
        facts: violations.map(v => ({
            figure: v.figure,
            capLevel: 'counterparty' as const,
            exceededBy: v.exceededBy,
        })),
    };
}
