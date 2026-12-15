import { REBATE_STATUS_VARIANT } from './rebateView';

export const REBATE_STATUSES = Object.keys(REBATE_STATUS_VARIANT);
export const REBATE_INTERVALS = ['month', 'quarter', 'half-year', 'year', 'end'];
export const REBATE_REVIEW_STATUSES = ['created', 'approval', 'returned', 'confirmed'];
export const REBATE_REVIEW_VARIANT = {
    created: 'warning',
    approval: 'info',
    returned: 'danger',
    confirmed: 'success',
} as const;
export const REBATE_SETTLEMENT_KINDS = ['regular', 'recovery'];
export const REBATE_KIND_VARIANT = { regular: 'neutral', recovery: 'warning' } as const;
export const REBATE_TRANSFER_STATUSES = ['not_sent', 'accepted', 'posted', 'rejected'];

interface RateFields {
    currentRatePercent: number | null;
    currentStep: number | null;
}

export interface RegisterRateView {
    ratePercent: number;
    step: number | null;
}

// No accrual yet means no rate to show; a rate of 0 below the first step is still a known rate.
export function registerRateView(row: RateFields): RegisterRateView | null {
    if (row.currentRatePercent === null) return null;
    return {
        ratePercent: row.currentRatePercent,
        step: row.currentStep === null ? null : row.currentStep + 1,
    };
}

interface LastSettlementFields {
    lastSettlementNumber: string | null;
    lastSettlementPeriodFrom: string | null;
    lastSettlementPeriodTo: string | null;
    lastSettlementAmount: number | null;
}

export interface RegisterLastSettlement {
    number: string;
    from: string;
    to: string;
    amount: number;
}

export function registerLastSettlement(row: LastSettlementFields): RegisterLastSettlement | null {
    if (
        row.lastSettlementNumber === null ||
        row.lastSettlementPeriodFrom === null ||
        row.lastSettlementPeriodTo === null ||
        row.lastSettlementAmount === null
    )
        return null;
    return {
        number: row.lastSettlementNumber,
        from: row.lastSettlementPeriodFrom,
        to: row.lastSettlementPeriodTo,
        amount: row.lastSettlementAmount,
    };
}

interface GoalFields {
    goalKind: string | null;
    goalValue: number | null;
    goalCurrency: string | null;
}

export type RegisterGoalView =
    | { kind: 'money'; minor: number; currency: string }
    | { kind: 'volume'; quantity: number };

export function registerGoalView(row: GoalFields): RegisterGoalView | null {
    if (row.goalValue === null) return null;
    if (row.goalKind === 'volume') return { kind: 'volume', quantity: row.goalValue };
    return row.goalCurrency === null
        ? null
        : { kind: 'money', minor: row.goalValue, currency: row.goalCurrency };
}
