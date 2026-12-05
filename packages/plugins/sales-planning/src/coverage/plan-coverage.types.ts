import type { ListFilter, ListSort } from 'shared';

export type PlanState = 'planned' | 'noPlan' | 'cancelled';

export interface PlanCoverageSummaryDto {
    territories: number;
    planned: number;
    noPlan: number;
    cancelled: number;
    withoutAssignee: number;
    territoriesOutside: number;
    outsideCustomers: number;
    outsidePairs: number;
}

export interface PlanCoverageTerritoryDto {
    territoryId: string;
    territoryName: string;
    channelId: string;
    channelName: string;
    planState: PlanState;
    members: number;
    assignee: 'assigned' | 'none';
    outsideCustomers: number | null;
    outsidePairs: number | null;
}

export interface OutsidePlanCustomerDto {
    territoryId: string;
    territoryName: string;
    channelId: string;
    channelName: string;
    counterpartyId: string;
    counterpartyName: string;
    since: string | null;
    outsidePairs: number | null;
}

export interface PlanCoverageListArgs {
    search?: string | null;
    skip?: number | null;
    take?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

export interface PlanCoveragePage<T> {
    items: T[];
    totalItems: number;
}
