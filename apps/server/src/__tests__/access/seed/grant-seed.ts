import { gqlOk } from '../harness/graphql';
import { postBatch, type ImportTarget } from './erp-import-seed';

const CREATE = `mutation($t: String!, $p: String!) { createApprovalRequest(requestType: $t, payload: $p) { id } }`;
const DAY = 24 * 3600 * 1000;

// One internal workflow request (the rule stays until #430) as the requester, and the registry row of a company-wide grant in the approvals service.
export async function seedGrantPair(
    target: ImportTarget,
    requesterToken: string,
    grant: { key: string; priceTypeCode: string; justification: string },
): Promise<string> {
    const created = await gqlOk<{ createApprovalRequest: { id: string } }>(
        target.baseUrl,
        'admin-api',
        CREATE,
        {
            t: 'discountGrantApproval',
            p: JSON.stringify({
                priceTypeCode: grant.priceTypeCode,
                percent: 1,
                validFrom: new Date().toISOString(),
                validTo: new Date(Date.now() + 30 * DAY).toISOString(),
                justification: grant.justification,
                requestedByJustification: grant.justification,
                counterpartyIds: null,
            }),
        },
        requesterToken,
    );
    await postBatch(
        target,
        'discountGrant',
        [
            {
                erpId: `access-grant-${grant.key}`,
                counterpartyErpIds: [],
                priceTypeCode: grant.priceTypeCode,
                percent: 1,
                validTo: new Date(Date.now() + 30 * DAY).toISOString(),
                justification: grant.justification,
                decision: 'pending',
            },
        ],
        `grant-${grant.key}`,
    );
    return created.createApprovalRequest.id;
}
