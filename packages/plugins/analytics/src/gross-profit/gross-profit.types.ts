import type { OrderGranularity } from '../order-analytics/order-metrics.types';
import type { SlicePropertyFilter } from '../order-slices/order-slices.types';

export type GrossProfitDimension = 'NONE' | 'COUNTERPARTY' | 'MANUFACTURER';

export interface GrossProfitFilters {
    counterpartyIds: string[];
    organizationIds: string[];
    manufacturerIds: string[];
    manufacturerGroupIds: string[];
    productCategoryIds: string[];
    counterpartyGroupIds: string[];
    productIds: string[];
    propertyFilters: SlicePropertyFilter[];
    excludeManufacturerIds: string[];
    excludeManufacturerGroupIds: string[];
    excludeProductCategoryIds: string[];
    excludeProductIds: string[];
    excludeCounterpartyIds: string[];
    excludeCounterpartyGroupIds: string[];
}

export interface GrossProfitRequest extends GrossProfitFilters {
    from: Date;
    to: Date;
    granularity: OrderGranularity;
    dimension: GrossProfitDimension;
    timeZone: string;
    // Fills the discount of every row; an older service ignores it and leaves the discount empty.
    includeDiscounts?: boolean;
}

export interface GrossProfitCoverage {
    linesTotal: number;
    linesWithCost: number;
    linesEstimated: number;
}

// Money fields are decimal strings; null when the row is not in the management currency (the service sends them empty).
export interface GrossProfitRow {
    periodStart: Date | null;
    dimensionId: string;
    currency: string;
    revenueNet: string;
    coveredRevenueNet: string | null;
    cost: string | null;
    grossProfit: string | null;
    // Retro bonus of all lines of the row, without VAT; null when the row is not in the management currency.
    retroBonus: string | null;
    coveredRetroBonus: string | null;
    grossProfitBeforeRetroBonus: string | null;
    // Discount given to customers, without VAT; null when it was not requested or the service has no such field.
    discount: string | null;
    // Lines of the row whose discount could not be derived; their revenue is in revenueNet, so the discount share is understated.
    discountLinesUnknown: number;
    coverage: GrossProfitCoverage;
}

export const emptyGrossProfitFilters = (): GrossProfitFilters => ({
    counterpartyIds: [],
    organizationIds: [],
    manufacturerIds: [],
    manufacturerGroupIds: [],
    productCategoryIds: [],
    counterpartyGroupIds: [],
    productIds: [],
    propertyFilters: [],
    excludeManufacturerIds: [],
    excludeManufacturerGroupIds: [],
    excludeProductCategoryIds: [],
    excludeProductIds: [],
    excludeCounterpartyIds: [],
    excludeCounterpartyGroupIds: [],
});
