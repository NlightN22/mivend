import type { ProductRuleFilter } from 'shared';

import type { ProductConflictDto } from './product-rule-types';

export const MAX_SHOWN_PRODUCTS = 500;
export const PREVIEW_PRODUCTS = 50;
export const PREVIEW_FALLBACK_CUSTOMERS = 20;
export const MAX_PRODUCT_REASON = 2000;

export interface TransferProduct {
    productId: number;
    // The ERP id; a product without one is not sent to the approvals service.
    erpId: string | null;
    name: string;
}

// The approved snapshot: the move is applied only while the same products would still move.
export interface ProductMove {
    selection: ProductRuleFilter[];
    productIds: number[];
    products: TransferProduct[];
    affectedCustomers: number;
}

export type TransferBlockerCode =
    | 'nothing_to_move'
    | 'rules_limit'
    | 'products_limit'
    | 'pairs_limit'
    | 'source_drift'
    | 'target_excluded'
    | 'target_extra'
    | 'conflicts';

export interface TransferBlocker {
    code: TransferBlockerCode;
    count: number;
}

export interface TransferCustomers {
    // In the source only: they fall back to the primary manager for the moved products.
    fallbackCount: number;
    fallbackWithoutPrimary: number;
    fallback: Array<{
        counterpartyId: string;
        erpId: string;
        name: string;
        hasPrimary: boolean;
    }>;
    // In both territories: the products move to the other manager.
    movingCount: number;
    // In the target only: they gain the products.
    gainingCount: number;
}

export interface ProductTransferPreviewDto {
    effectiveDate: string;
    receivingHeadAdministratorId: string;
    receivingHeadName: string | null;
    productCount: number;
    products: Array<{ id: string; erpId: string | null; name: string }>;
    customers: TransferCustomers;
    blockers: TransferBlocker[];
    conflicts: ProductConflictDto[];
}

export interface ProductTransferInput {
    fromTerritoryId: string;
    toTerritoryId: string;
    selection: ProductRuleFilter[];
}

export interface CreateProductTransferInput extends ProductTransferInput {
    reason: string;
}
