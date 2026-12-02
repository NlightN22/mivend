import type { CreditApprovalBody, CreditTrigger } from './types';

type CreditNumbers = Pick<
    CreditApprovalBody['credit'],
    'limit' | 'currentDebt' | 'orderAmount' | 'overdueDays' | 'reason'
>;

const cents = (decimal: number): number => Math.round(decimal * 100);

// Derived from the numbers the request carries, exactly as the approvals service checks them; a prepayment request has none.
export function deriveCreditTriggers(credit: CreditNumbers): CreditTrigger[] {
    if (credit.reason) return [];
    const triggers: CreditTrigger[] = [];
    if (cents(credit.currentDebt) + cents(credit.orderAmount) > cents(credit.limit)) {
        triggers.push('limit-exceeded');
    }
    if (credit.overdueDays >= 1) triggers.push('overdue');
    return triggers;
}

// An approval covers the same controls or fewer; a control that fires now and did not when it was given needs a new request.
export function approvalCovers(approved: CreditNumbers, live: CreditNumbers): boolean {
    const had = deriveCreditTriggers(approved);
    return deriveCreditTriggers(live).every(t => had.includes(t));
}
