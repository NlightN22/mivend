import { adminApi } from './client';
import {
    SalesPlanDismissedChangesDocument,
    SalesPlanTransferChangesDocument,
    type SalesPlanChangeKind,
} from './generated/graphql';

export interface SalesPlanChangeFacts {
    id: string;
    kind: SalesPlanChangeKind;
    territoryName: string;
    effectiveFrom: string;
    customers: number;
    products: number;
}

export interface SalesPlanTransferChange extends SalesPlanChangeFacts {
    canDismiss: boolean;
}

export interface SalesPlanDismissedChange extends SalesPlanChangeFacts {
    comment: string;
    dismissedByName: string | null;
    dismissedAt: string;
}

export async function fetchSalesPlanTransferChanges(
    planId: string,
): Promise<SalesPlanTransferChange[]> {
    return (await adminApi(SalesPlanTransferChangesDocument, { planId })).salesPlanTransferChanges;
}

export async function fetchSalesPlanDismissedChanges(
    planId: string,
): Promise<SalesPlanDismissedChange[]> {
    return (await adminApi(SalesPlanDismissedChangesDocument, { planId }))
        .salesPlanDismissedChanges;
}
