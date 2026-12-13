import type { ListFilter, ListSort } from 'shared';

export type PlanState = 'planned' | 'noPlan' | 'cancelled';

export interface PlanCoverageSummaryDto {
    territories: number;
    planned: number;
    noPlan: number;
    cancelled: number;
    withoutAssignee: number;
    territoriesOutside: number;
    outsidePartners: number;
    // Of those, partners outside the caller's partner scope (listed unnamed).
    hiddenPartners: number;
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
    outsidePartners: number | null;
    outsidePairs: number | null;
}

export interface OutsidePlanPartnerDto {
    territoryId: string;
    territoryName: string;
    channelId: string;
    channelName: string;
    // Null for a partner outside the caller's partner scope.
    partnerId: string | null;
    partnerName: string | null;
    partnerNumber: string | null;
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
    hiddenPartners?: number;
}
