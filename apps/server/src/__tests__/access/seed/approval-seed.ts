import { gqlOk, login } from '../harness/graphql';
import type { ImportTarget } from './erp-import-seed';
import {
    APPROVAL_REQUESTERS,
    STAFF_PASSWORD,
    counterpartyErpId,
    staffEmail,
    type ApprovalKey,
} from './fixture-plan';

export interface ApprovalSeedIds {
    creditTerms: Record<ApprovalKey, string>;
}

const CREDIT = `query($e: String!) { creditTermExtensionRequests(counterpartyErpId: $e) { id } }`;

export async function seedApprovals(
    target: ImportTarget,
    baseUrl: string,
    superadmin: string,
): Promise<ApprovalSeedIds> {
    const out = { creditTerms: {} } as ApprovalSeedIds;
    // Each branch client's manager files a term extension through the product mutation; the approvals service decides it.
    for (const key of Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[]) {
        const requester = await login(
            baseUrl,
            'admin-api',
            staffEmail(APPROVAL_REQUESTERS[key]),
            STAFF_PASSWORD,
        );
        await gqlOk(
            baseUrl,
            'admin-api',
            `mutation($i: CreditTermRequestInput!) { requestCreditTermExtension(input: $i) { id } }`,
            {
                i: {
                    counterpartyErpId: counterpartyErpId(key),
                    requestedExtraDays: 5,
                    justification: 'access scope probe',
                },
            },
            requester,
        );
    }
    for (const key of Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[]) {
        const found = await gqlOk<{ creditTermExtensionRequests: { id: string }[] }>(
            baseUrl,
            'admin-api',
            CREDIT,
            { e: counterpartyErpId(key) },
            superadmin,
        );
        out.creditTerms[key] = found.creditTermExtensionRequests[0].id;
    }
    return out;
}
