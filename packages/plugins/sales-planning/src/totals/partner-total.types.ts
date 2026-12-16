import type { ListFilter, ListSort } from 'shared';

import type { PlanBasis } from '../types';

export interface PartnerTotalPeriod {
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

export interface PartnerTotalFlags {
    missingPrimary: boolean;
    missingProduct: boolean;
    draftOnly: boolean;
    notAdded: boolean;
    otherTerritory: boolean;
}

export interface PartnerTotalPlanDto {
    planId: string;
    number: string;
    periodStart: string;
    periodEnd: string;
    // Null for a draft: only approved amounts are shown.
    amount: number | null;
    state: TotalPlanState;
}

export interface PartnerTotalPartDto {
    territoryId: string;
    territoryName: string;
    territoryType: string;
    channelName: string;
    amount: number | null;
    // Months of the membership inside the period that no counted plan of the part covers (YYYY-MM).
    uncoveredMonths: string[];
    plans: PartnerTotalPlanDto[];
}

export interface PartnerTotalDto extends PartnerTotalFlags {
    partnerId: string;
    partnerName: string | null;
    partnerNumber: string | null;
    total: number | null;
    primaryAmount: number | null;
    productAmount: number | null;
    // Months no counted primary plan covers; empty when the caller sees no primary part.
    uncoveredMonths: string[];
    parts: PartnerTotalPartDto[];
}

export interface PartnerTotalsDto {
    partners: number;
    total: number | null;
    primaryAmount: number | null;
    productAmount: number | null;
    missingPrimary: number;
    missingProduct: number;
    draftOnly: number;
    notAdded: number;
    otherTerritory: number;
}

export interface PartnerTotalNodeDto {
    personErpId: string | null;
    name: string | null;
    totals: PartnerTotalsDto;
}

export interface PartnerTotalLevelDto {
    path: Array<{ personErpId: string; name: string | null }>;
    node: PartnerTotalNodeDto;
    children: PartnerTotalNodeDto[];
    childCount: number;
    directPartners: number;
}

export interface PartnerTotalListArgs {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    // Only the partners placed on the person, not the ones of the people below.
    directOnly?: boolean | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}
