export interface PartnerTerritoryMemberListOptions {
    take?: number | null;
    skip?: number | null;
    asOf?: string | null;
    includeClosed?: boolean | null;
    search?: string | null;
}

export interface PartnerTerritoryMemberDto {
    id: string;
    uuid: string;
    partnerId: string;
    partnerNumber: string | null;
    partnerName: string | null;
    territoryId: string;
    territoryName: string;
    channelId: string;
    kind: string;
    validFrom: string;
    validTo: string | null;
}

export interface PartnerMemberCounterpartyDto {
    id: string;
    erpId: string;
    name: string;
    inn: string | null;
}

export interface TerritoryPartnerRowDto extends PartnerTerritoryMemberDto {
    // Null when the partner is outside the caller's partner scope.
    visibleCounterpartyCount: number | null;
    hiddenCounterpartyCount: number | null;
    counterparties: PartnerMemberCounterpartyDto[];
}

export interface PartnerTerritoryConflictDto {
    partnerId: string;
    partnerNumber: string;
    partnerName: string;
    channelId: string;
    channelName: string;
    memberTerritory: { id: string; name: string };
    territories: Array<{ id: string; name: string; counterpartyCount: number }>;
    counterpartyCount: number;
}

export interface TerritoryParityChannelDto {
    channelId: string;
    channelName: string;
    stored: number;
    derived: number;
    matching: number;
    noPartner: number;
    partnerHasNoTerritory: number;
    otherTerritory: number;
    kindDiffers: number;
    derivedOnly: number;
}

export interface TerritoryParitySampleDto {
    counterpartyId: string;
    counterpartyErpId: string;
    channelId: string;
    territoryId: string;
    kind: string;
    side: string;
    reason: string;
}

export interface TerritoryParityDto {
    day: string;
    channels: TerritoryParityChannelDto[];
    sample: TerritoryParitySampleDto[];
}
