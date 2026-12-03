import type { OrderGranularity } from '../order-analytics/order-metrics.types';

export interface SliceCondition {
    productIds: string[];
    manufacturerIds: string[];
    manufacturerGroupIds: string[];
    productCategoryIds: string[];
}

export interface TurnoverSlice {
    sliceId: string;
    customerIds: string[];
    condition?: Partial<SliceCondition>;
    negateCondition?: boolean;
    validFrom?: Date | null;
    validTo?: Date | null;
}

export interface OrderSlicesRequest {
    from: Date;
    to: Date;
    granularity: OrderGranularity;
    timeZone: string;
    organizationIds: string[];
    slices: TurnoverSlice[];
}

export interface SliceTurnoverRow {
    sliceId: string;
    periodStart: Date | null;
    currency: string;
    orderCount: number | null;
    productQuantity: string;
    productAmount: string;
    linesWithoutAmount: number;
}

export const MAX_SLICES_PER_CALL = 80;
export const MAX_IDS_PER_LIST = 10_000;
export const MAX_IDS_PER_CALL = 50_000;
export const MAX_CALLS_PER_QUERY = 25;
export const MAX_ABORT_ATTEMPTS = 3;
