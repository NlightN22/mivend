import { adminApi } from './client';
import { fetchCounterpartyContractTerms } from './contracts';
import { uploadMultipart } from './contractFiles';
import { fetchPartnerCounterparties } from './partners';
import {
    PrintRebateAccrualReportDocument,
    PrintRebateAgreementAnnexDocument,
    PrintRebateAgreementSupplementDocument,
    RebateAgreementDocumentsDocument,
    RebateCoveredContractsDocument,
    RebateSignedDocumentsDocument,
    SetRebateCoveredContractsDocument,
    UploadRebateSignedDocumentDocument,
    type RebateAgreementDocumentsQuery,
    type RebateCoveredContractsQuery,
    type RebateSignedDocumentsQuery,
} from './generated/graphql';

export type CoveredContract = NonNullable<
    RebateCoveredContractsQuery['rebateAgreement']
>['coveredContracts'][number];
export type SignedDocuments = NonNullable<
    RebateSignedDocumentsQuery['rebateAgreementSignedDocuments']
>;
export type SignedDocumentContract = SignedDocuments['contracts'][number];
export type RebateDocument = RebateAgreementDocumentsQuery['rebateAgreementDocuments'][number];

export const COVERED_CONTRACTS_CAP = 200;
export const SIGNED_DOCUMENT_SUBJECT = 'rebate-agreement';

export interface ContractCandidate {
    contractId: string;
    number: string;
    name: string | null;
    counterpartyId: string;
    counterpartyName: string;
}

export async function fetchCoveredContracts(uuid: string): Promise<CoveredContract[]> {
    const data = await adminApi(RebateCoveredContractsDocument, { uuid });
    return data.rebateAgreement?.coveredContracts ?? [];
}

export async function setCoveredContracts(uuid: string, contractIds: string[]): Promise<void> {
    await adminApi(SetRebateCoveredContractsDocument, { uuid, contractIds });
}

export async function fetchSignedDocuments(uuid: string): Promise<SignedDocuments | null> {
    return (await adminApi(RebateSignedDocumentsDocument, { uuid })).rebateAgreementSignedDocuments;
}

export function uploadSignedDocument(
    contractId: string,
    kind: string,
    agreementUuid: string,
    file: File,
): Promise<void> {
    return uploadMultipart(
        UploadRebateSignedDocumentDocument,
        { contractId, kind, subjectType: SIGNED_DOCUMENT_SUBJECT, subjectUuid: agreementUuid },
        file,
    );
}

export async function fetchRebateDocuments(uuid: string): Promise<RebateDocument[]> {
    return (await adminApi(RebateAgreementDocumentsDocument, { uuid })).rebateAgreementDocuments;
}

export async function printRebateSupplement(uuid: string): Promise<RebateDocument> {
    return (await adminApi(PrintRebateAgreementSupplementDocument, { uuid }))
        .printRebateAgreementSupplement;
}

export async function printRebateAnnex(uuid: string): Promise<void> {
    await adminApi(PrintRebateAgreementAnnexDocument, { uuid });
}

export async function printRebateReport(uuid: string, month: string): Promise<void> {
    await adminApi(PrintRebateAccrualReportDocument, { uuid, month });
}

// Customer contracts of the counterparties linked to the partner: a partner has few counterparties, each a few contracts.
export async function fetchPartnerContractCandidates(
    partnerId: string,
): Promise<ContractCandidate[]> {
    const page = await fetchPartnerCounterparties(
        partnerId,
        COVERED_CONTRACTS_CAP,
        0,
        undefined,
        true,
    );
    const withContracts = page.items.filter(c => c.contractCount > 0);
    const lists = await Promise.all(
        withContracts.map(async c => ({
            counterparty: c,
            contracts: await fetchCounterpartyContractTerms(c.counterpartyId),
        })),
    );
    return lists.flatMap(({ counterparty, contracts }) =>
        contracts
            .filter(c => c.isCustomerContract && c.isActive)
            .map(c => ({
                contractId: c.id,
                number: c.number,
                name: c.name ?? null,
                counterpartyId: counterparty.counterpartyId,
                counterpartyName: counterparty.name,
            })),
    );
}
