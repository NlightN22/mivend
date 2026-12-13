import type { ListFilter, ListSort } from 'shared';

import type { PlanBasis } from '../types';

export interface CustomerTotalPeriod {
    from: string;
    to: string;
    metric: string;
    basis: PlanBasis;
}

// counted: added to the total; every other state is shown with its reason and never added.
export type TotalPlanState =
    | 'counted'
    | 'draft'
    | 'longer'
    | 'partial'
    | 'overlap'
    | 'otherBasis'
    | 'otherDefinition';

export interface CustomerTotalFlags {
    missingPrimary: boolean;
    missingProduct: boolean;
    draftOnly: boolean;
    notAdded: boolean;
    otherTerritory: boolean;
}

export interface CustomerTotalPlanDto {
    planId: string;
    number: string;
    periodStart: string;
    periodEnd: string;
    // Null for a draft: only approved amounts are shown.
    amount: number | null;
    state: TotalPlanState;
}

export interface CustomerTotalPartDto {
    territoryId: string;
    territoryName: string;
    territoryType: string;
    channelName: string;
    amount: number | null;
    // Months of the membership inside the period that no counted plan of the part covers (YYYY-MM).
    uncoveredMonths: string[];
    plans: CustomerTotalPlanDto[];
}

export interface CustomerTotalDto extends CustomerTotalFlags {
    partnerId: string;
    partnerName: string | null;
    partnerNumber: string | null;
    total: number | null;
    primaryAmount: number | null;
    productAmount: number | null;
    // Months no counted primary plan covers; empty when the caller sees no primary part.
    uncoveredMonths: string[];
    parts: CustomerTotalPartDto[];
}

export interface CustomerTotalsDto {
    customers: number;
    total: number | null;
    primaryAmount: number | null;
    productAmount: number | null;
    missingPrimary: number;
    missingProduct: number;
    draftOnly: number;
    notAdded: number;
    otherTerritory: number;
}

export interface CustomerTotalNodeDto {
    personErpId: string | null;
    name: string | null;
    totals: CustomerTotalsDto;
}

export interface CustomerTotalLevelDto {
    path: Array<{ personErpId: string; name: string | null }>;
    node: CustomerTotalNodeDto;
    children: CustomerTotalNodeDto[];
    childCount: number;
    directCustomers: number;
}

export interface CustomerTotalListArgs {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    // Only the customers placed on the person, not the ones of the people below.
    directOnly?: boolean | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}
