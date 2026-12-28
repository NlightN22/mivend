import type { StateCounts, SummaryState } from '@mivend/plugin-commitment-tracking';
import type { ListFilter, ListSort } from 'shared';

import type { StructureLogDetails } from './entities/partner-structure-log.entity';

export interface PartnerScope {
    all: boolean;
    administratorIds: string[];
    // Read-only: partners with an open link to a counterparty the caller sees; never set for a write.
    linked?: boolean;
}

export interface PartnerInput {
    name: string;
    status?: string | null;
}

export interface PartnerCreateInput extends Omit<PartnerInput, 'name'> {
    counterpartyId: string;
    responsibleAdministratorId?: string | null;
    name?: string | null;
    siteIds?: string[] | null;
}

export interface PartnerListOptions {
    take?: number | null;
    skip?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

export interface PartnerDto {
    limitedView: boolean;
    id: number;
    uuid: string;
    number: string;
    name: string;
    responsibleAdministratorId: string | null;
    responsibleName: string | null;
    status: string;
    reviewReason: string | null;
    reviewedAt: Date | null;
    reviewedById: string | null;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
    priceTypeId: string | null;
    counterpartyCount: number;
    createdAt: Date;
    ledgerCurrency: string;
    creditUsedMinor: number | null;
    turnover12mMinor: number | null;
    territories: Array<{ id: string; name: string }>;
}

export interface PartnerCounterpartyDto {
    counterpartyId: number;
    erpId: string;
    name: string;
    inn: string | null;
    kpp: string | null;
    isActive: boolean;
    validFrom: string;
    contractCount: number;
}

export interface PartnerPortalUserDto {
    id: string;
    firstName: string;
    lastName: string;
    emailAddress: string;
    portalRole: string | null;
    active: boolean;
    phoneNumber: string | null;
    lastLoginAt: Date | null;
}

export interface PartnerPortalCounterpartyDto {
    counterpartyId: number;
    name: string;
    userCount: number;
    users: PartnerPortalUserDto[];
}

export interface PartnerTaxIdOverlapDto {
    taxId: string;
    partnerCount: number;
    counterpartyCount: number;
    partners: Array<{ id: number; number: string; name: string }>;
}

export interface PartnerStructureLogPartnerDto {
    id: number;
    number: string | null;
    name: string | null;
}

export interface PartnerStructureLogDto {
    details: StructureLogDetails | null;
    id: number;
    uuid: string;
    operation: string;
    reason: string;
    actorAdministratorId: string | null;
    effectiveDate: string;
    partnerIds: number[];
    partners: PartnerStructureLogPartnerDto[];
    counterpartyIds: number[];
    createdAt: Date;
}

export interface PartnerSiteDto {
    siteId: number;
    uuid: string;
    number: string | null;
    name: string;
    counterpartyId: number;
    counterpartyName: string;
    groupName: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    addressSource: string;
    locationConfirmed: boolean;
    lastCheckedAt: Date | null;
    isActive: boolean;
    defects: string[];
    validFrom: string | null;
    origin: 'counterparty' | 'direct' | null;
    directlyLinked: boolean;
}

export interface SiteListOptions {
    take?: number | null;
    skip?: number | null;
    filter?: ListFilter | null;
    sort?: ListSort | null;
}

export interface SiteRegistryItemDto extends Omit<
    PartnerSiteDto,
    'validFrom' | 'origin' | 'directlyLinked'
> {
    partners: Array<{ id: number; number: string; name: string }>;
}

export interface PartnerCandidateDto {
    counterpartyId: number;
    erpId: string;
    name: string;
    inn: string | null;
    taxIdDefect: string | null;
    linked: boolean;
    partnerId: number | null;
    partnerNumber: string | null;
    partnerName: string | null;
}

export interface PartnerCommitmentSummaryDto {
    partnerId: number;
    worstState: SummaryState;
    worstCounterpartyId: string;
    worstRatio: string | null;
    counts: StateCounts;
    evaluatedAt: Date | null;
    counterpartiesWithCommitments: number;
    counterpartiesVisible: number;
    partiallyVisible: boolean;
    hasLeftOut: boolean;
}

export interface PartnerFinanceFigureDto {
    currency: string;
    balanceMinor: number;
    debtMinor: number;
    overdueMinor: number;
}

export interface PartnerFinanceCounterpartyDto {
    counterpartyId: string;
    name: string;
    inn: string | null;
    isActive: boolean;
    hasData: boolean;
    dataAsOf: Date | null;
    limitMinor: number | null;
    usedMinor: number | null;
    figures: PartnerFinanceFigureDto[];
}

export interface PartnerFinanceCurrencyDto {
    currency: string;
    balanceMinor: number;
    debtMinor: number;
    overdueMinor: number;
    notDueMinor: number;
    overdue1to30Minor: number;
    overdue31to60Minor: number;
    overdueOver60Minor: number;
}

export interface PartnerFinanceDto {
    partnerId: string;
    limitCurrency: string;
    hasCredit: boolean;
    creditLimitMinor: number | null;
    usedMinor: number | null;
    availableMinor: number | null;
    currencies: PartnerFinanceCurrencyDto[];
    counterparties: PartnerFinanceCounterpartyDto[];
    counterpartiesVisible: number;
    counterpartiesWithoutData: number;
    dataAsOf: Date | null;
    exchangeAsOf: Date | null;
}
