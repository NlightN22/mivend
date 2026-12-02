import { gqlOk, login } from '../harness/graphql';
import { postBatch, type ImportTarget } from './erp-import-seed';
import {
    APPROVAL_REQUESTERS,
    PRICE_TYPES,
    STAFF_PASSWORD,
    counterpartyErpId,
    staffEmail,
    type ApprovalKey,
} from './fixture-plan';

export interface ApprovalSeedIds {
    grants: Record<ApprovalKey, string>;
    probe: string;
    creditTerms: Record<ApprovalKey, string>;
}

const GRANT = `mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { id } }`;
const REGISTRY = `{ discountRegistryPage(options: { take: 100 }) { items { approvalRequestId justification } } }`;
export const approvalGrantJustification = (label: string): string => `access-approval-${label}`;
const CREDIT = `query($e: String!) { creditTermExtensionRequests(counterpartyErpId: $e) { id } }`;

export async function seedApprovals(
    target: ImportTarget,
    baseUrl: string,
    superadmin: string,
): Promise<ApprovalSeedIds> {
    const out = { grants: {}, creditTerms: {} } as ApprovalSeedIds;
    // Company-wide grants stay on the internal workflow; the requesters are the same managers as before.
    const day = 24 * 3600 * 1000;
    const file = async (token: string, label: string): Promise<void> => {
        await gqlOk(
            baseUrl,
            'admin-api',
            GRANT,
            {
                i: {
                    priceTypeCode: PRICE_TYPES.a,
                    percent: 1,
                    validFrom: new Date().toISOString(),
                    validTo: new Date(Date.now() + 30 * day).toISOString(),
                    justification: approvalGrantJustification(label),
                },
            },
            token,
        );
    };
    for (const key of Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[]) {
        const token = await login(
            baseUrl,
            'admin-api',
            staffEmail(APPROVAL_REQUESTERS[key]),
            STAFF_PASSWORD,
        );
        await file(token, key);
        if (key === 'a-own') await file(token, 'probe');
    }
    const registry = await gqlOk<{
        discountRegistryPage: { items: { approvalRequestId: string; justification: string }[] };
    }>(baseUrl, 'admin-api', REGISTRY, undefined, superadmin);
    const requestOf = (label: string): string =>
        registry.discountRegistryPage.items.find(
            i => i.justification === approvalGrantJustification(label),
        )!.approvalRequestId;
    for (const key of Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[])
        out.grants[key] = requestOf(key);
    out.probe = requestOf('probe');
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
