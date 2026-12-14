import type { ID } from '@vendure/core';
import type { CounterpartyFilterParameter } from '@mivend/plugin-counterparty';

export const TERRITORY_STATUSES = ['active', 'inactive'] as const;
export type TerritoryStatus = (typeof TERRITORY_STATUSES)[number];

export const TERRITORY_TYPES = ['primary', 'product'] as const;
export type TerritoryType = (typeof TERRITORY_TYPES)[number];

export interface TerritoryScope {
    kind: 'own' | 'team' | 'all';
    administratorId: string | null;
    // The caller and everybody below them in the reporting hierarchy; null for the whole company.
    teamAdministratorIds: string[] | null;
    // The same team as ERP user ids, to match counterparty.managerErpId (managers without an administrator included).
    teamErpIds: string[] | null;
}

export interface TerritoryDto {
    id: string;
    uuid: string;
    name: string;
    departmentErpId: string;
    channelId: string;
    channelName: string;
    status: TerritoryStatus;
    type: TerritoryType;
    headAdministratorId: string;
    headName: string;
    currentAssigneeId: string | null;
    currentAssigneeName: string | null;
    currentPositionId: string | null;
    currentPositionName: string | null;
    assigneeVacant: boolean;
    currentMemberCount: number;
    canEdit: boolean;
}

export interface TerritoryMemberDto {
    id: string;
    uuid: string;
    territoryId: string;
    counterpartyId: string;
    partnerId: string;
    counterpartyErpId: string;
    counterpartyName: string;
    validFrom: string;
    validTo: string | null;
}

export interface TerritoryAssigneeDto {
    id: string;
    uuid: string;
    territoryId: string;
    positionId: string | null;
    positionName: string | null;
    administratorId: string | null;
    administratorName: string | null;
    vacant: boolean;
    validFrom: string;
    validTo: string | null;
}

export interface TerritoryListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    filter?: Record<string, unknown> | null;
    sort?: Record<string, 'ASC' | 'DESC'> | null;
}

export interface TerritoryMemberListOptions {
    take?: number | null;
    skip?: number | null;
    asOf?: string | null;
    includeClosed?: boolean | null;
    search?: string | null;
}

export interface CreateTerritoryInput {
    name: string;
    departmentErpId: string;
    channelId: string;
    // Defaults to the creator.
    headAdministratorId?: ID | null;
    assigneeAdministratorId?: ID | null;
    // Defaults to primary; never changed afterwards.
    type?: TerritoryType | null;
}

export interface SalesChannelDto {
    id: string;
    uuid: string;
    name: string;
    active: boolean;
    territoryCount: number;
}

export interface SalesChannelListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    activeOnly?: boolean | null;
}

export interface TerritoryFillCriteria {
    search?: string | null;
    readiness?: string | null;
    myTeam?: boolean | null;
    filter?: CounterpartyFilterParameter | null;
}

export interface TerritoryFillPreviewDto {
    effectiveDate: string;
    totalMatching: number;
    addableCount: number;
    fillCeiling: number;
    takenCount: number;
    conflictCount: number;
    conflicts: TerritoryFillConflictDto[];
    items: Array<{
        id: string;
        number: string;
        name: string;
        takenInChannel: boolean;
        productConflict: boolean;
    }>;
}

export interface TerritoryFillConflictDto {
    id: string;
    name: string;
    otherTerritoryName: string;
    otherTerritories: number;
    products: number;
}

export interface TerritoryCoverageCardDto {
    groupErpId: string;
    groupName: string;
    channelId: string;
    channelName: string;
    total: number;
    withTerritory: number;
    withoutTerritory: number;
}

export type UnassignedReason = 'no-partner' | 'partner-has-no-territory';

export interface UnassignedCounterpartyDto {
    id: string;
    erpId: string;
    name: string;
    groupErpId: string | null;
    groupName: string | null;
    daysWithout: number;
    reason: UnassignedReason;
}

export interface UnassignedListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    filter?: Record<string, unknown> | null;
    sort?: Record<string, 'ASC' | 'DESC'> | null;
}

export interface TerritoryCompositionDto {
    territoryId: string;
    name: string;
    channelName: string;
    departmentErpId: string;
    headAdministratorId: string;
    assigneeAdministratorId: string | null;
    memberPartnerUuids: string[];
}

export interface CounterpartyGroupDto {
    erpId: string;
    name: string;
    path: string;
    counterparties: number;
}

export interface TerritoryControlDto {
    groupErpId: string;
    groupName: string;
    channelId: string;
    channelName: string;
}
