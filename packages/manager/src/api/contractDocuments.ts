import { adminApi } from './client';
import {
    ContractDocumentsDocument,
    IssueContractFileSheetDocument,
    PrintContractDocumentDocument,
    IssueEquipmentAnnexDocument,
    IssueEquipmentSettlementActDocument,
    WithdrawEquipmentSettlementActDocument,
    EquipmentAnnexResidualDocument,
    type ContractDocumentsQuery,
    type EquipmentAnnexResidualQuery,
} from './generated/graphql';

export type ContractDocumentRow = ContractDocumentsQuery['contractDocuments'][number];

export const CONTRACT_FORM_KINDS = [
    'contract-framework',
    'contract-deferred-payment',
    'contract-commitment-annex',
    'contract-supplementary-agreement',
] as const;
export type ContractFormKind = (typeof CONTRACT_FORM_KINDS)[number];

export async function fetchContractDocuments(contractId: string): Promise<ContractDocumentRow[]> {
    return (await adminApi(ContractDocumentsDocument, { contractId })).contractDocuments;
}

export async function printContractDocument(
    contractId: string,
    kind: ContractFormKind,
    amendmentId: string | null,
): Promise<void> {
    await adminApi(PrintContractDocumentDocument, { contractId, kind, amendmentId });
}

export const EQUIPMENT_ANNEX_KIND = 'contract-equipment-annex';
export const EQUIPMENT_ACT_KIND = 'contract-equipment-settlement-act';
export const SETTLEMENT_OUTCOMES = ['write_off', 'carry_over', 'return'] as const;
export type SettlementOutcome = (typeof SETTLEMENT_OUTCOMES)[number];

export interface CarryOverTerms {
    equipmentDescription: string;
    brandManufacturerId: string;
    writeOffPercent: string;
    termFrom: string;
    termTo: string;
}

export async function issueEquipmentAnnex(
    contractId: string,
    equipmentDescription: string,
    language: string,
): Promise<void> {
    await adminApi(IssueEquipmentAnnexDocument, {
        input: { contractId, equipmentDescription, language },
    });
}

export async function issueEquipmentSettlementAct(input: {
    annexUuid: string;
    outcome: SettlementOutcome;
    language: string;
    returnedEquipment?: string | null;
    carryOver?: CarryOverTerms | null;
}): Promise<void> {
    await adminApi(IssueEquipmentSettlementActDocument, { input });
}

export async function withdrawEquipmentSettlementAct(actUuid: string): Promise<void> {
    await adminApi(WithdrawEquipmentSettlementActDocument, { actUuid });
}

export async function fetchAnnexResidual(
    annexUuid: string,
): Promise<EquipmentAnnexResidualQuery['equipmentAnnexResidual']> {
    return (await adminApi(EquipmentAnnexResidualDocument, { annexUuid })).equipmentAnnexResidual;
}

export async function issueContractFileSheet(fileUuid: string): Promise<void> {
    await adminApi(IssueContractFileSheetDocument, { fileUuid });
}
