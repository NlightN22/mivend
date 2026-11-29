export const TERRITORY_STATUSES = ['active', 'inactive'] as const;
export type TerritoryStatus = (typeof TERRITORY_STATUSES)[number];

export interface TerritoryScope {
    kind: 'own' | 'department' | 'all';
    administratorId: string | null;
    // The caller's department and the ones below it; null for the whole company.
    departmentErpIds: string[] | null;
}

export interface TerritoryDto {
    id: string;
    uuid: string;
    code: string;
    name: string;
    departmentErpId: string;
    channel: string;
    status: TerritoryStatus;
    currentAssigneeId: string | null;
    currentMemberCount: number;
    canEdit: boolean;
}

export interface TerritoryMemberDto {
    id: string;
    uuid: string;
    territoryId: string;
    counterpartyId: string;
    counterpartyErpId: string;
    counterpartyName: string;
    validFrom: string;
    validTo: string | null;
}

export interface TerritoryAssigneeDto {
    id: string;
    uuid: string;
    territoryId: string;
    administratorId: string;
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
}

export interface CreateTerritoryInput {
    code: string;
    name: string;
    departmentErpId: string;
    channel: string;
    assigneeAdministratorId?: string | null;
    validFrom?: string | null;
}
