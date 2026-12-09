import type { SlicePropertyFilter } from '../order-slices/order-slices.types';

export const UNIT_STATES = ['ACTIVE', 'FADING', 'LOST', 'NEW'] as const;
export type UnitState = (typeof UNIT_STATES)[number];

export const CYCLE_BASES = ['OWN', 'HYBRID', 'FALLBACK'] as const;
export type CycleBasis = (typeof CYCLE_BASES)[number];

export type UnitSort =
    | 'LAST_SHIPMENT_ASC'
    | 'LAST_SHIPMENT_DESC'
    | 'AMOUNT_DESC'
    | 'SHIPMENT_DAYS_DESC'
    | 'GAPS_SINCE_LAST_DESC'
    | 'MEDIAN_GAP_DESC';

// The service takes at most 50,000 counterparty ids per call and 1000 rows per page.
export const MAX_UNIT_IDS = 50_000;
export const MAX_UNIT_PAGE = 1_000;
// The service takes at most 200 single-unit counterparties per call.
export const MAX_SINGLE_UNIT_IDS = 200;

export interface UnitActivityRequest {
    // Counterparty ERP ids, already cut to what the viewer may see.
    counterpartyIds: string[];
    from: Date;
    to: Date;
    asOf: Date;
    timeZone: string;
    sort: UnitSort;
    states: UnitState[];
    pageSize: number;
    pageToken: string;
}

export interface UnitActivityRow {
    unitId: string;
    lastShipmentDate: Date | null;
    firstShipmentDate: Date | null;
    shipmentDays: number;
    medianGapDays: string | null;
    amount: string;
    state: UnitState;
    daysSinceLast: number;
    gapsSinceLast: string | null;
    // The cycle the state is judged by: own median gap, blended with the group cycle, or the group cycle alone.
    cycleDays: number | null;
    cycleBasis: CycleBasis | null;
    // Counterparty of the unit; deliveryPointId is null for a counterparty-level or folded unit.
    counterpartyId: string;
    deliveryPointId: string | null;
}

export interface UnitActivityPage {
    rows: UnitActivityRow[];
    nextPageToken: string;
    stateCounts: Record<UnitState, number>;
}

// Product and customer filters of one count call, all in ERP ids; they are ANDed on the lines before a unit amount is summed.
export interface ActiveUnitFilters {
    counterpartyGroupIds: string[];
    organizationIds: string[];
    manufacturerIds: string[];
    manufacturerGroupIds: string[];
    productCategoryIds: string[];
    productIds: string[];
    propertyFilters: SlicePropertyFilter[];
    excludeManufacturerIds: string[];
    excludeManufacturerGroupIds: string[];
    excludeProductCategoryIds: string[];
    excludeProductIds: string[];
}

export const noUnitFilters = (): ActiveUnitFilters => ({
    counterpartyGroupIds: [],
    organizationIds: [],
    manufacturerIds: [],
    manufacturerGroupIds: [],
    productCategoryIds: [],
    productIds: [],
    propertyFilters: [],
    excludeManufacturerIds: [],
    excludeManufacturerGroupIds: [],
    excludeProductCategoryIds: [],
    excludeProductIds: [],
});

export interface UnitSet {
    setId: string;
    // Counterparty ERP ids, already cut to what the viewer may see.
    unitIds: string[];
}

export const ACTIVITY_SPLITS = [
    'MANUFACTURER',
    'PRODUCT_CATEGORY',
    'COUNTERPARTY_MANAGER',
] as const;
export type ActivitySplit = (typeof ACTIVITY_SPLITS)[number];

export interface ActiveUnitCountRequest {
    from: Date;
    to: Date;
    timeZone: string;
    // Decimal string with at most two fraction digits; empty means any positive net shipment.
    threshold: string;
    filters: ActiveUnitFilters;
    sets: UnitSet[];
    // Absent: one total per set and month. A unit can sit in several values, so rows of one split are never added up.
    split?: { by: ActivitySplit; mainManagerOnly?: boolean };
    // Absent means counterparty units.
    unit?: 'COUNTERPARTY' | 'DELIVERY_POINT';
    // Counterparties folded into one delivery-point unit; ignored for counterparty units.
    singleUnitCounterpartyIds?: string[];
}

export interface ActiveUnitCountRow {
    setId: string;
    periodStart: Date | null;
    // Empty without a split or for a counterparty without a link to the dimension.
    dimensionId: string;
    activeUnits: number;
}
