import { adminApi } from './client';
import {
    ContractDocumentsDocument,
    IssueContractFileSheetDocument,
    PrintContractDocumentDocument,
    IssueEquipmentAnnexDocument,
    type ContractDocumentsQuery,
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
export async function issueEquipmentAnnex(
    contractId: string,
    equipmentDescription: string,
    language: string,
): Promise<void> {
    await adminApi(IssueEquipmentAnnexDocument, {
        input: { contractId, equipmentDescription, language },
    });
}

export async function issueContractFileSheet(fileUuid: string): Promise<void> {
    await adminApi(IssueContractFileSheetDocument, { fileUuid });
}
