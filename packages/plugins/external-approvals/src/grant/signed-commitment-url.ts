import { httpsLink } from '../request-links';

// The page of the special terms, where the signed paper of the commitment is shown; sent only for the customer-signed level.
export function signedCommitmentUrl(
    managerPublicUrl: string | undefined,
    documentPath: string | undefined,
    row: { payload: { commitmentLevel?: string | null } },
): string | undefined {
    if (row.payload.commitmentLevel !== 'customer-signed' || !documentPath) return undefined;
    return httpsLink(managerPublicUrl, documentPath);
}
