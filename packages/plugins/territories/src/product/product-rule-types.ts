export type TypedCharacteristicKind = 'text' | 'number' | 'boolean';

// One typed characteristic condition: text contains, a number range (inclusive) or a yes/no value, by the characteristic key.
export interface TypedCharacteristic {
    key: string;
    kind: TypedCharacteristicKind;
    contains?: string;
    min?: number;
    max?: number;
    value?: boolean;
}

export interface ProductRuleFilter {
    // Collection ids; a product matches when it is in any of them.
    collectionIds?: number[];
    // Manufacturer ids; a product matches when it has any of them.
    manufacturerIds?: number[];
    // One entry per property: facet value ids (OR inside), the entries are ANDed.
    properties?: number[][];
    // Case-insensitive part of the product name.
    namePart?: string;
    // Several entries of one key are ORed, different keys are ANDed (the search service's semantics).
    characteristics?: TypedCharacteristic[];
    productIds?: number[];
}

export interface ProductRuleInput {
    exclude: boolean;
    filter: ProductRuleFilter;
    // Optional end of the rule; open by default.
    validTo?: string | null;
}

export interface ProductRuleRow {
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: ProductRuleFilter;
}

export interface TerritoryProductRuleDto {
    id: string;
    uuid: string;
    territoryId: string;
    exclude: boolean;
    validFrom: string;
    validTo: string | null;
    filter: ProductRuleFilter;
}

export interface ProductConflictDto {
    counterpartyId: string;
    counterpartyErpId: string;
    otherTerritoryId: string;
    otherTerritoryName: string;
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
