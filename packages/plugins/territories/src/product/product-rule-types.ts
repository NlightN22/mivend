import type { ProductRuleFilter } from 'shared';

export interface TerritoryProductRuleDto {
    id: string;
    uuid: string;
    territoryId: string;
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: ProductRuleFilter;
    productScopeUuid: string | null;
    scopeVersion: number | null;
}

export interface ProductConflictDto {
    counterpartyId: string;
    counterpartyErpId: string;
    counterpartyName: string;
    otherTerritoryId: string;
    otherTerritoryName: string;
    partnerNumber: string | null;
    partnerName: string | null;
    products: number;
    from: string;
    to: string | null;
}

export interface ProductRulesPreviewDto {
    // The day the change would start.
    effectiveDate: string;
    effectiveProducts: number;
    pairs: number;
    conflictCount: number;
    productsLimit: number;
    pairsLimit: number;
    overProductsLimit: boolean;
    overPairsLimit: boolean;
    conflicts: ProductConflictDto[];
}
