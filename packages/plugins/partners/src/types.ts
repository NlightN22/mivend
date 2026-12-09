import type { ListFilter, ListSort } from 'shared';

export interface PartnerScope {
    all: boolean;
    administratorIds: string[];
}

export interface PartnerInput {
    name: string;
    responsibleAdministratorId?: string | null;
    segment?: string | null;
    relationshipType?: string | null;
    defaultPriceType?: string | null;
}

export interface PartnerCreateInput extends Omit<PartnerInput, 'name'> {
    counterpartyId: string;
    name?: string | null;
}

export interface PartnerListOptions {
    take?: number | null;
    skip?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

export interface PartnerDto {
    id: number;
    uuid: string;
    number: string;
    name: string;
    responsibleAdministratorId: string | null;
    responsibleName: string | null;
    segment: string | null;
    relationshipType: string | null;
    defaultPriceType: string | null;
    counterpartyCount: number;
    createdAt: Date;
}

export interface PartnerCounterpartyDto {
    counterpartyId: number;
    erpId: string;
    name: string;
    inn: string | null;
    kpp: string | null;
    validFrom: string;
}
