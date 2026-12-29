export const CREDIT_TERM_GAP_CODES = [
    'days-empty',
    'main-over-counterparty',
    'days-over-partner',
    'no-distribution',
] as const;
export type CreditTermGapCode = (typeof CREDIT_TERM_GAP_CODES)[number];

export interface TermGapContract {
    isActive: boolean;
    creditType: boolean;
    finished: boolean;
    isMain: boolean;
    debtDaysLimit: number | null;
    carriesLimit: boolean;
}

export interface TermGapCounterparty {
    paymentDelayDays: number;
    contracts: TermGapContract[];
}

export interface TermGapPartner {
    creditLimitAmount: number | null;
    creditTermDays: number | null;
    counterparties: TermGapCounterparty[];
}

const counts = (c: TermGapContract): boolean => c.isActive && c.creditType && !c.finished;

// The SQL twin is creditTermGapRowsSql in partner-credit-term-gap-sql.ts.
export function contractTermGaps(
    partner: TermGapPartner,
    counterparty: TermGapCounterparty,
    contract: TermGapContract,
): CreditTermGapCode[] {
    if ((partner.creditLimitAmount ?? 0) <= 0 || !counts(contract)) return [];
    const days = contract.debtDaysLimit ?? 0;
    const gaps: CreditTermGapCode[] = [];
    if (days === 0) gaps.push('days-empty');
    if (contract.isMain && days > counterparty.paymentDelayDays)
        gaps.push('main-over-counterparty');
    if (partner.creditTermDays !== null && days > partner.creditTermDays)
        gaps.push('days-over-partner');
    return gaps;
}

export function hasNoDistribution(partner: TermGapPartner): boolean {
    if ((partner.creditLimitAmount ?? 0) <= 0) return false;
    return !partner.counterparties.some(cp =>
        cp.contracts.some(c => counts(c) && (c.carriesLimit || (c.debtDaysLimit ?? 0) > 0)),
    );
}
