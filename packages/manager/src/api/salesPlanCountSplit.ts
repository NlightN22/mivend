import { adminApi } from './client';
import {
    SalesPlanCountSplitDocument,
    type SalesPlanCountSplitBy,
    type SalesPlanCountSplitQuery,
} from './generated/graphql';

export type CountSplitBy = SalesPlanCountSplitBy;
export type CountSplit = SalesPlanCountSplitQuery['salesPlanCountSplit'];
export type CountSplitRow = CountSplit['rows'][number];

export const COUNT_SPLIT_CHOICES: readonly CountSplitBy[] = ['brand', 'productCategory', 'manager'];

// One analytics call on the server; as slow as the fact itself.
export async function fetchCountSplit(input: {
    planId: string;
    lineId: string;
    kpiCode: string;
    month: string;
    by: CountSplitBy;
}): Promise<CountSplit> {
    const data = await adminApi(SalesPlanCountSplitDocument, input, {
        single: { timeoutMs: 120_000 },
    });
    return data.salesPlanCountSplit;
}
