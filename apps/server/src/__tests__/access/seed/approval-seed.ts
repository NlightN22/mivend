import { gqlOk } from '../harness/graphql';
import { postBatch, type ImportTarget } from './erp-import-seed';
import { APPROVAL_REQUESTERS, counterpartyErpId, type ApprovalKey } from './fixture-plan';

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
    // Term extensions are decided by the approvals service, so the seed files them already pending, no request is sent.
    await postBatch(
        target,
        'creditTermExtension',
        Object.keys(APPROVAL_REQUESTERS).map(key => ({
            erpId: `access-credit-term-${key}`,
            counterpartyErpId: counterpartyErpId(key as ApprovalKey),
            requestedExtraDays: 5,
            justification: 'access scope probe',
            decision: 'pending',
        })),
    );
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
