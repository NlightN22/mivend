import { gqlOk, login } from '../harness/graphql';
import { postBatch, type ImportTarget } from './erp-import-seed';
import {
    APPROVAL_REQUESTERS,
    STAFF_PASSWORD,
    counterpartyErpId,
    staffEmail,
    type ApprovalKey,
} from './fixture-plan';
import type { OrderSeedIds } from './orders-seed';

export interface ApprovalSeedIds {
    adjustments: Record<ApprovalKey, string>;
    creditTerms: Record<ApprovalKey, string>;
    probe: string;
}

// One department-head step for every type, so a branch head is the natural decider (same as seed-approvals.mjs).
const WORKFLOWS = ['priceAdjustmentApproval'];

const CREATE = `mutation($p: String!) { createApprovalRequest(requestType: "priceAdjustmentApproval",
    payload: $p) { id } }`;
const CREDIT = `query($e: String!) { creditTermExtensionRequests(counterpartyErpId: $e) { id } }`;

export async function seedApprovals(
    target: ImportTarget,
    baseUrl: string,
    superadmin: string,
    ordering: OrderSeedIds,
): Promise<ApprovalSeedIds> {
    for (const type of WORKFLOWS)
        await gqlOk(
            baseUrl,
            'admin-api',
            `mutation($t: String!) { upsertWorkflowDefinition(requestType: $t, displayName: $t,
                steps: [{ order: 0, role: "department-head", requiredPermission: "ApproveDiscountRequest",
                escalatesTo: [] }]) { requestType } }`,
            { t: type },
            superadmin,
        );
    const lineOf = async (orderId: string): Promise<{ id: string; variantId: string }> => {
        const r = await gqlOk<{
            order: { lines: { id: string; productVariant: { id: string } }[] };
        }>(
            baseUrl,
            'admin-api',
            `query($id: ID!) { order(id: $id) { lines { id productVariant { id } } } }`,
            { id: orderId },
            superadmin,
        );
        const line = r.order.lines[0];
        return { id: line.id, variantId: line.productVariant.id };
    };
    const out = { adjustments: {}, creditTerms: {} } as ApprovalSeedIds;
    const adjust = async (token: string, orderId: string): Promise<string> => {
        const line = await lineOf(orderId);
        const payload = JSON.stringify({
            orderId,
            orderLineId: line.id,
            variantId: line.variantId,
            requestedPrice: 1,
            justification: 'access scope probe',
        });
        const r = await gqlOk<{ createApprovalRequest: { id: string } }>(
            baseUrl,
            'admin-api',
            CREATE,
            { p: payload },
            token,
        );
        return r.createApprovalRequest.id;
    };
    for (const key of Object.keys(APPROVAL_REQUESTERS) as ApprovalKey[]) {
        const token = await login(
            baseUrl,
            'admin-api',
            staffEmail(APPROVAL_REQUESTERS[key]),
            STAFF_PASSWORD,
        );
        out.adjustments[key] = await adjust(token, ordering.orders[key].id);
        if (key === 'a-own') out.probe = await adjust(token, ordering.orders[key].id);
    }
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
