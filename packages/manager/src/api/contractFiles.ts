import { signInHeaders, signInUrl } from '@mivend/ui-kit/src/composables/signIn/signInRequest';
import { MAX_UPLOAD_BYTES } from 'shared/src/upload-limits';

import { i18n } from '../i18n';
import { adminApi, AdminApiError } from './client';
import {
    CounterpartyContractsDocument,
    ConfirmContractFileDocument,
    CorrectContractFileConfirmationDocument,
    DeleteContractFileDocument,
    UploadAmendmentFileDocument,
    UploadContractFileDocument,
    type CounterpartyContractsQuery,
} from './generated/graphql';

export type ContractRow = CounterpartyContractsQuery['counterpartyContracts']['items'][number];
export type ContractFileItem = ContractRow['files'][number];

export const CONTRACT_FILE_KINDS = ['scan', 'power-of-attorney-scan', 'other'] as const;

export interface ContractsQuery {
    search?: string;
    withoutScan?: boolean;
    page: number;
    pageSize: number;
}

export async function fetchCounterpartyContracts(
    counterpartyId: string,
    q: ContractsQuery,
): Promise<{ items: ContractRow[]; totalItems: number }> {
    const result = await adminApi(CounterpartyContractsDocument, {
        counterpartyId,
        search: q.search || undefined,
        withoutScan: q.withoutScan || undefined,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
    });
    return result.counterpartyContracts;
}

export async function countContractsWithoutScan(counterpartyId: string): Promise<number> {
    const result = await adminApi(CounterpartyContractsDocument, {
        counterpartyId,
        withoutScan: true,
        take: 0,
    });
    return result.counterpartyContracts.totalItems;
}

export const CONTRACT_FILE_ORIGINS = ['own-form', 'client-form'] as const;

export async function confirmContractFile(
    uuid: string,
    origin: string,
    signedOn: string,
    correction: boolean,
    acknowledgeMismatch = false,
): Promise<void> {
    const variables = { uuid, origin, signedOn, acknowledgeMismatch };
    if (correction) await adminApi(CorrectContractFileConfirmationDocument, variables);
    else await adminApi(ConfirmContractFileDocument, variables);
}

export async function deleteContractFile(uuid: string): Promise<void> {
    await adminApi(DeleteContractFileDocument, { uuid });
}

function tooLargeError(): AdminApiError {
    const limitMb = Math.round(MAX_UPLOAD_BYTES / (1024 * 1024));
    return new AdminApiError(i18n.global.t('customers.contracts.errors.tooLarge', { limitMb }), {
        code: 'CONTRACT_FILE_TOO_LARGE',
        maxBytes: MAX_UPLOAD_BYTES,
    });
}

// GraphQL multipart request: the generic client only sends JSON.
export async function uploadMultipart(
    document: unknown,
    variables: Record<string, string | null>,
    file: File,
): Promise<void> {
    if (file.size > MAX_UPLOAD_BYTES) throw tooLargeError();
    const query = String(document);
    const body = new FormData();
    body.append('operations', JSON.stringify({ query, variables: { ...variables, file: null } }));
    body.append('map', JSON.stringify({ '0': ['variables.file'] }));
    body.append('0', file, file.name);
    const response = await fetch(signInUrl('/admin-api', query), {
        method: 'POST',
        headers: { 'Apollo-Require-Preflight': 'true', ...signInHeaders(query) },
        credentials: 'include',
        body,
    });
    if (response.status === 413) throw tooLargeError();
    if (!response.ok) throw new Error(`Admin API error: ${response.status}`);
    const json = (await response.json()) as {
        errors?: { message: string; extensions?: Record<string, unknown> }[];
    };
    if (json.errors?.length) {
        throw new AdminApiError(
            json.errors.map(e => e.message).join('; '),
            json.errors[0].extensions,
        );
    }
}

export function uploadContractFile(contractId: string, kind: string, file: File): Promise<void> {
    return uploadMultipart(UploadContractFileDocument, { contractId, kind }, file);
}

export function uploadAmendmentFile(
    contractId: string,
    amendmentId: string,
    file: File,
): Promise<void> {
    return uploadMultipart(UploadAmendmentFileDocument, { contractId, amendmentId }, file);
}
