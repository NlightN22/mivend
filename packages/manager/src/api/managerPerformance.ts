import { AdminApiError, adminApi } from './client';
import {
    SalesPlanManagerPerformanceDocument,
    type SalesPlanManagerPerformanceQuery,
} from './generated/graphql';

export type ManagerPerformanceRow =
    SalesPlanManagerPerformanceQuery['salesPlanManagerPerformance'][number];

// A caller without the right to read plans gets an empty list: there is nothing to show, not a failure.
export async function fetchManagerPerformance(
    administratorId: string,
    month: string,
): Promise<ManagerPerformanceRow[]> {
    try {
        const data = await adminApi(SalesPlanManagerPerformanceDocument, {
            administratorId,
            month,
        });
        return data.salesPlanManagerPerformance;
    } catch (error) {
        if (error instanceof AdminApiError && error.code === 'FORBIDDEN') return [];
        throw error;
    }
}
