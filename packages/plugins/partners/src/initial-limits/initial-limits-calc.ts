// Owner method 2026-12-22, window and line set 2026-12-26: amount = max(average check of 6 months + 10%, monthly turnover / 6), up to whole thousands.
export const AUTO_MONTHLY_TURNOVER_MINOR = 20_000_000n;
export const TERM_CEILING_DAYS = 5;
export const PLACEHOLDER_TERM_DAYS = 3;
const THOUSAND_MINOR = 100_000n;
const WINDOW_MONTHS = 6n;

export interface CounterpartyActivity {
    turnover6mMinor: bigint;
    saleDocuments6m: number;
    paymentCycleDays: number | null;
}

export interface InitialProposal {
    monthlyTurnoverMinor: bigint;
    averageCheckMinor: bigint;
    amountMinor: bigint;
    termDays: number;
    termSource: 'payment-cycle' | 'placeholder';
    mode: 'auto' | 'manual' | 'no-history';
}

const ceilTo = (value: bigint, step: bigint): bigint => ((value + step - 1n) / step) * step;
const ceilDiv = (a: bigint, b: bigint): bigint => (a + b - 1n) / b;

export function initialTerm(cycleDays: number | null): {
    days: number;
    source: InitialProposal['termSource'];
} {
    if (cycleDays === null || !Number.isFinite(cycleDays) || cycleDays < 1) {
        return { days: PLACEHOLDER_TERM_DAYS, source: 'placeholder' };
    }
    return { days: Math.min(TERM_CEILING_DAYS, Math.ceil(cycleDays)), source: 'payment-cycle' };
}

export function proposeInitialLimit(activity: CounterpartyActivity): InitialProposal {
    const term = initialTerm(activity.paymentCycleDays);
    const turnover = activity.turnover6mMinor;
    const documents = BigInt(Math.max(0, activity.saleDocuments6m));
    if (turnover <= 0n || documents === 0n) {
        return {
            monthlyTurnoverMinor: 0n,
            averageCheckMinor: 0n,
            amountMinor: 0n,
            termDays: term.days,
            termSource: term.source,
            mode: 'no-history',
        };
    }
    const monthly = turnover / WINDOW_MONTHS;
    const average = turnover / documents;
    const byCheck = ceilDiv(average * 110n, 100n);
    const byTurnover = ceilDiv(monthly, 6n);
    const amount = ceilTo(byCheck > byTurnover ? byCheck : byTurnover, THOUSAND_MINOR);
    return {
        monthlyTurnoverMinor: monthly,
        averageCheckMinor: average,
        amountMinor: amount,
        termDays: term.days,
        termSource: term.source,
        mode: monthly < AUTO_MONTHLY_TURNOVER_MINOR ? 'auto' : 'manual',
    };
}

export interface PartnerRollup {
    amountMinor: bigint;
    termDays: number | null;
}

// The partner figure is the sum of its counterparties' limits and the longest term, as the credit init rule.
export function rollUpPartner(proposals: InitialProposal[]): PartnerRollup {
    const priced = proposals.filter(p => p.amountMinor > 0n);
    return {
        amountMinor: priced.reduce((sum, p) => sum + p.amountMinor, 0n),
        termDays: priced.length ? Math.max(...priced.map(p => p.termDays)) : null,
    };
}
