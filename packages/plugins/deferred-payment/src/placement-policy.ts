import type { PaymentForm, PlacementRoute } from 'shared';

export interface PlacementInput {
    form: PaymentForm;
    limitControlled: boolean;
    exceeded: boolean;
    // The term control: overdue debt of a limit-controlled buyer holds the order like an excess does.
    overdue?: boolean;
    // Kept in the input, no longer used: an over-limit order always goes to the manager route.
    allowExceeding?: boolean;
    acknowledged?: boolean;
    // The matrix case of the order holds it for a manager (layer 2); read only when the limit is not exceeded.
    confirmationHold?: boolean;
    // Policy rows of the credit cases; absent means the default `hold`.
    limitHold?: boolean;
    overdueHold?: boolean;
    // A line is below the floor price or has none: a manager (via the approvals service) releases the order.
    floorApproval?: boolean;
}

export interface PlacementDecision {
    route: PlacementRoute;
    countsAgainstLimit: boolean;
    creditLimitExceeded: boolean;
    creditOverdue: boolean;
    prepayment: boolean;
}

// Layer 1: the credit limit decides when exceeded; layer 2: the order's matrix case (docs/payments.md).
// A card payment covers the excess plus the order, so it cures an over-limit order.
export function decidePlacement(input: PlacementInput): PlacementDecision {
    const { form, limitControlled, exceeded } = input;
    const confirmationHold = input.confirmationHold === true || input.floorApproval === true;
    if (form === 'card') {
        return {
            route: 'after-payment',
            countsAgainstLimit: false,
            creditLimitExceeded: false,
            creditOverdue: false,
            prepayment: false,
        };
    }
    const overdue = input.overdue === true;
    if (limitControlled && (exceeded || overdue)) {
        const creditHold =
            (exceeded && input.limitHold !== false) || (overdue && input.overdueHold !== false);
        return {
            route: creditHold || confirmationHold ? 'manager-confirmation' : 'erp-now',
            countsAgainstLimit: true,
            creditLimitExceeded: exceeded,
            creditOverdue: overdue,
            prepayment: false,
        };
    }
    return {
        route: confirmationHold ? 'manager-confirmation' : 'erp-now',
        countsAgainstLimit: true,
        creditLimitExceeded: false,
        creditOverdue: false,
        prepayment: !limitControlled,
    };
}

// Card pays the debt above the limit that already exists plus the whole order (kopecks).
export function payableAmountKopecks(
    form: PaymentForm,
    totalKopecks: number,
    excessKopecks: number,
): number {
    return form === 'card' ? totalKopecks + excessKopecks : totalKopecks;
}
