import type { CycleBasis, UnitListOutcome, UnitState } from '@mivend/plugin-analytics';
import type { ListFilter } from 'shared';

export type FadingSortField = 'lastShipmentDate' | 'daysSince' | 'gapsSinceLast';

export interface FadingListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    states?: UnitState[] | null;
    filter?: ListFilter | null;
    sort?: { field: FadingSortField; dir: 'ASC' | 'DESC' } | null;
}

export interface FadingCustomerDto {
    counterpartyId: string | null;
    counterpartyName: string;
    territoryNames: string[];
    responsibleNames: string[];
    lastShipmentDate: Date | null;
    daysSinceLast: number;
    medianGapDays: number | null;
    cycleDays: number | null;
    cycleBasis: CycleBasis | null;
    shipmentDays: number;
    // Minor units of the management currency, net of returns.
    amount: number;
    state: UnitState;
}

export interface FadingListDto {
    outcome: UnitListOutcome;
    items: FadingCustomerDto[];
    totalItems: number;
    stateCounts: Array<{ state: UnitState; customers: number }>;
    scopeCustomers: number;
}
