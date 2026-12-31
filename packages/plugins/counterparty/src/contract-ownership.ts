import type { UuidEntity } from 'shared';

import type { Contract } from './entities/contract.entity';
import type { FieldOwner } from './counterparty-ownership';

export type ContractColumn = Exclude<keyof Contract, keyof UuidEntity> | 'uuid';

// The only place contract field authority is decided; a new Contract column fails to compile until listed.
export const CONTRACT_FIELD_OWNERS = {
    name: 'portal',
    organizationId: 'portal',
    currency: 'portal',
    priceTypeId: 'portal',
    contractKind: 'portal',
    paymentKind: 'portal',
    paymentDelayDays: 'portal',
    brandManufacturerId: 'portal',
    isActive: 'portal',
    contractDate: 'portal',
    validFrom: 'portal',
    validTo: 'portal',
    settlementMode: 'portal',
    autoRenewal: 'portal',
    renewalNoticeDays: 'portal',
    equipmentValueMinor: 'portal',
    equipmentWriteOffPercent: 'portal',
    creditLimit: 'erp',
    debtDaysLimit: 'erp',
    controlledIndividually: 'erp',
    effectiveCreditLimit: 'erp',
    isCustomerContract: 'erp',
    erpId: 'local',
    uuid: 'local',
    number: 'local',
    version: 'local',
    creditChangeVersion: 'local',
    intendedCreditLimit: 'local',
    intendedDebtDaysLimit: 'local',
    intendedVersion: 'local',
    counterpartyId: 'local',
    contractType: 'local',
    searchKey: 'local',
    finishedOn: 'local',
    closeBlockers: 'local',
    signerName: 'local',
    signerBasis: 'local',
    signingChannel: 'local',
    signedOn: 'local',
    templateVersion: 'local',
    terminationReason: 'local',
    terminatedOn: 'local',
    vatRatePercent: 'local',
    deliveryTerms: 'local',
    noticeEmail: 'local',
} as const satisfies Record<ContractColumn, FieldOwner>;

export const CONTRACT_PORTAL_COLUMNS = (
    Object.keys(CONTRACT_FIELD_OWNERS) as ContractColumn[]
).filter(column => CONTRACT_FIELD_OWNERS[column] === 'portal');
