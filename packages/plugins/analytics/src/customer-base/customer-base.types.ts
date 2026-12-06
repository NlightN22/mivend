export const UNIT_STATES = ['ACTIVE', 'FADING', 'LOST', 'NEW'] as const;
export type UnitState = (typeof UNIT_STATES)[number];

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
}

export interface UnitActivityPage {
    rows: UnitActivityRow[];
    nextPageToken: string;
    stateCounts: Record<UnitState, number>;
}
