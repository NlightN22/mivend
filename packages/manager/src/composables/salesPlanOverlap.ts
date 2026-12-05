import { AdminApiError } from '../api/client';

export interface SalesPlanOverlap {
    // Null when the caller may not open the plan that holds the period.
    planId: string | null;
    planNumber: string;
    periodStart: string;
    periodEnd: string;
}

export function salesPlanOverlap(error: unknown): SalesPlanOverlap | null {
    if (!(error instanceof AdminApiError) || error.code !== 'SALES_PLAN_PERIOD_OVERLAP') {
        return null;
    }
    const { planId, planNumber, periodStart, periodEnd } = error.extensions ?? {};
    return {
        planId: typeof planId === 'string' ? planId : null,
        planNumber: String(planNumber),
        periodStart: String(periodStart),
        periodEnd: String(periodEnd),
    };
}
