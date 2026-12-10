import { adminApi } from './client';
import {
    ContractAmendmentFilesDocument,
    ContractAmendmentsDocument,
    ContractCardDocument,
    ContractReferenceListsDocument,
    ContractSettingsDocument,
    CounterpartyContractTermsDocument,
    CreateContractDocument,
    RenewContractDocument,
    UpdateContractDocument,
    type ContractAmendmentFilesQuery,
    type ContractAmendmentsQuery,
    type ContractFieldsFragment,
    type CreateContractInput,
    type UpdateContractInput,
} from './generated/graphql';

export type ContractView = ContractFieldsFragment;
export type AmendmentFileView =
    ContractAmendmentFilesQuery['contractAmendments'][number]['files'][number];
export type ContractAmendmentView = ContractAmendmentsQuery['contractAmendments'][number] & {
    files: AmendmentFileView[];
};

export interface ContractSettings {
    maxTermMonths: number;
    expiringDays: number;
}

// The server defaults, used only when the setting is unset.
const DEFAULT_SETTINGS: ContractSettings = { maxTermMonths: 12, expiringDays: 30 };

export async function fetchContractSettings(): Promise<ContractSettings> {
    const { globalSettings } = await adminApi(ContractSettingsDocument);
    const f = globalSettings.customFields;
    return {
        maxTermMonths: f?.contractMaxTermMonths ?? DEFAULT_SETTINGS.maxTermMonths,
        expiringDays: f?.contractExpiringDays ?? DEFAULT_SETTINGS.expiringDays,
    };
}

export async function fetchCounterpartyContractTerms(
    counterpartyId: string,
): Promise<ContractView[]> {
    return (await adminApi(CounterpartyContractTermsDocument, { counterpartyId })).contracts;
}

export async function fetchContract(id: string): Promise<ContractView | null> {
    return (await adminApi(ContractCardDocument, { id })).contract ?? null;
}

export async function createContract(input: CreateContractInput): Promise<ContractView> {
    return (await adminApi(CreateContractDocument, { input })).createContract;
}

export async function updateContract(input: UpdateContractInput): Promise<ContractView> {
    return (await adminApi(UpdateContractDocument, { input })).updateContract;
}

export async function renewContract(
    id: string,
    term: { termMonths: number } | { validTo: string },
): Promise<ContractView> {
    const vars = { id, termMonths: null, validTo: null, ...term };
    return (await adminApi(RenewContractDocument, vars)).renewContract;
}

export async function fetchContractAmendments(
    contractId: string,
): Promise<ContractAmendmentView[]> {
    const [terms, files] = await Promise.all([
        adminApi(ContractAmendmentsDocument, { contractId }),
        adminApi(ContractAmendmentFilesDocument, { contractId }),
    ]);
    const byId = new Map(files.contractAmendments.map(a => [a.id, a.files]));
    return terms.contractAmendments.map(a => ({ ...a, files: byId.get(a.id) ?? [] }));
}

export interface ContractReferenceLists {
    priceTypes: { value: string; label: string }[];
    currencies: string[];
    defaultCurrency: string;
}

// Price types are matched by their ERP id and currencies by code, as the server checks them.
export async function fetchContractReferenceLists(): Promise<ContractReferenceLists> {
    const { priceTypes, activeChannel } = await adminApi(ContractReferenceListsDocument);
    return {
        priceTypes: priceTypes.flatMap(p =>
            p.externalId ? [{ value: p.externalId, label: p.name }] : [],
        ),
        currencies: activeChannel.availableCurrencyCodes ?? [],
        defaultCurrency: activeChannel.defaultCurrencyCode ?? '',
    };
}
