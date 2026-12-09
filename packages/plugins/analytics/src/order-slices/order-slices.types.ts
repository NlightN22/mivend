import type { OrderGranularity } from '../order-analytics/order-metrics.types';

export interface SliceCondition {
    productIds: string[];
    manufacturerIds: string[];
    manufacturerGroupIds: string[];
    productCategoryIds: string[];
    propertyFilters: SlicePropertyFilter[];
}

// Exactly one condition kind per entry (valueIds, contains, min/max or boolValue); the service rejects anything else.
export interface SlicePropertyFilter {
    propertyId: string;
    valueIds?: string[];
    contains?: string;
    min?: number;
    max?: number;
    boolValue?: boolean;
    // ANDed with the other entries of the same property instead of ORed.
    andWithSameProperty?: boolean;
}

export interface TurnoverSlice {
    sliceId: string;
    customerIds: string[];
    // Narrows the other selectors (AND, subtree); never offered alone, so the viewer scope always applies.
    customerGroupIds?: string[];
    // Customers listing one of these as a manager, main or not (AND with customerIds when both are given).
    counterpartyAnyManagerIds?: string[];
    condition?: Partial<SliceCondition>;
    negateCondition?: boolean;
    // A line also has to match any of these (when given) and none of the excluded ones; each must be non-empty.
    includeConditions?: Array<Partial<SliceCondition>>;
    excludeConditions?: Array<Partial<SliceCondition>>;
    validFrom?: Date | null;
    validTo?: Date | null;
}

// ORDERS: order lines. SALES: realization lines net of returns, revenue without VAT, services not counted.
export type SliceBasis = 'ORDERS' | 'SALES';

export interface OrderSlicesRequest {
    basis?: SliceBasis;
    from: Date;
    to: Date;
    granularity: OrderGranularity;
    timeZone: string;
    organizationIds: string[];
    slices: TurnoverSlice[];
    // SALES only: count these ERP contracts and answer one row per contract.
    contractIds?: string[];
}

export interface SliceTurnoverRow {
    sliceId: string;
    periodStart: Date | null;
    currency: string;
    orderCount: number | null;
    productQuantity: string;
    productAmount: string;
    linesWithoutAmount: number;
    // Set only for a request with contractIds; empty: documents without a contract.
    contractId?: string;
}

export const MAX_SLICES_PER_CALL = 80;
export const MAX_IDS_PER_LIST = 10_000;
export const MAX_IDS_PER_CALL = 50_000;
export const MAX_CALLS_PER_QUERY = 25;
export const MAX_ABORT_ATTEMPTS = 3;
// SALES calls run one at a time in the service and take seconds each.
export const MAX_SALES_CALLS_PER_READ = 4;
export const MAX_SALES_SLICES_PER_CALL = 40;

// One counter of slice calls for a whole read (all KPIs, months and levels); `exceeded` tells the caller why the answer is too large.
export interface SliceCallBudget {
    remaining: number;
    exceeded: boolean;
}

export const MAX_CALLS_PER_READ = 25;

export const newSliceCallBudget = (total: number = MAX_CALLS_PER_READ): SliceCallBudget => ({
    remaining: total,
    exceeded: false,
});

// What the viewer may see, read once and shared by every query of one read; null means no restriction.
export interface SliceScope {
    visible: ReadonlySet<string> | null;
    managers: ReadonlySet<string> | null;
}
