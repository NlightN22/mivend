import type { ListFilter } from 'shared';

export interface StaffPositionDto {
    id: string;
    uuid: string;
    name: string;
    headAdministratorId: string | null;
    headName: string | null;
    holderAdministratorId: string | null;
    holderName: string | null;
    holderSince: string | null;
    vacant: boolean;
    territoryCount: number;
}

export interface TerritoryVacancyDto {
    positionId: string;
    positionName: string;
    headNames: string[];
    vacantSince: string | null;
    territoryCount: number;
    territoryNames: string[];
}

export interface VacancyListOptions {
    take?: number | null;
    skip?: number | null;
    filter?: ListFilter | null;
}

export interface PositionListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    onlyVacant?: boolean | null;
    positionId?: number | null;
}
