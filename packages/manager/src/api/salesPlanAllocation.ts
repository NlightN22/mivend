import { adminApi } from './client';
import {
    AllocateSalesPlanLineDocument,
    PreviewSalesPlanAllocationDocument,
    type SalesPlanAllocationInput,
    type SalesPlanAllocationPreviewFieldsFragment,
} from './generated/graphql';

export type AllocationPreview = SalesPlanAllocationPreviewFieldsFragment;
export type AllocationMethod = SalesPlanAllocationInput['method'];

export const ALLOCATION_METHODS: readonly AllocationMethod[] = [
    'weights',
    'history',
    'seasonality',
    'even',
    'manual',
];

export async function previewAllocation(
    input: SalesPlanAllocationInput,
): Promise<AllocationPreview> {
    return (await adminApi(PreviewSalesPlanAllocationDocument, { input }))
        .previewSalesPlanAllocation;
}

export async function allocateLine(input: SalesPlanAllocationInput): Promise<void> {
    await adminApi(AllocateSalesPlanLineDocument, { input });
}
