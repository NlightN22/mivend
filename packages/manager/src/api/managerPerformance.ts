import { adminApi } from './client';
import {
    SalesPlanManagerPerformanceDocument,
    type SalesPlanManagerPerformanceQuery,
} from './generated/graphql';

export type ManagerPerformanceRow =
    SalesPlanManagerPerformanceQuery['salesPlanManagerPerformance'][number];

export async function fetchManagerPerformance(
    administratorId: string,
    month: string,
): Promise<ManagerPerformanceRow[]> {
    const data = await adminApi(SalesPlanManagerPerformanceDocument, { administratorId, month });
    return data.salesPlanManagerPerformance;
}
