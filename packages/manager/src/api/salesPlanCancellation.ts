import { adminApi } from './client';
import {
    RequestSalesPlanCancellationDocument,
    SalesPlanCancellationStateDocument,
    type SalesPlanCancellationStateQuery,
} from './generated/graphql';

export type SalesPlanCancellationState =
    SalesPlanCancellationStateQuery['salesPlanCancellationState'];

export async function fetchSalesPlanCancellation(
    planId: string,
): Promise<SalesPlanCancellationState> {
    return (await adminApi(SalesPlanCancellationStateDocument, { planId }))
        .salesPlanCancellationState;
}

export async function requestSalesPlanCancellation(planId: string, reason: string): Promise<void> {
    await adminApi(RequestSalesPlanCancellationDocument, { planId, reason });
}
