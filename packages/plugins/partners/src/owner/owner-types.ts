export interface PartnerOwnerHistoryDto {
    id: number;
    positionName: string;
    administratorId: string | null;
    validFrom: string;
    validTo: string | null;
    changedByName: string | null;
}

export interface PartnerOwnerDto {
    ownerAdministratorId: string | null;
    ownerName: string | null;
    source: 'override' | 'territory' | null;
    positionId: number | null;
    positionName: string | null;
    since: string | null;
    territoryName: string | null;
    visibleVia: 'all' | 'own' | 'team';
    history: PartnerOwnerHistoryDto[];
}
