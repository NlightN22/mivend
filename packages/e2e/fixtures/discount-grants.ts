import { postBatch, waitForRun } from '../helpers/api';

export interface DiscountGrantSeed {
    e2eCounterpartyErpId: string;
    otherCounterpartyErpId: string;
}

const DAY = 24 * 60 * 60 * 1000;
// Grants are filed and settled through the production apply code by the seed gateway discountGrant record.
export async function seedDiscountGrants(seed: DiscountGrantSeed): Promise<void> {
    const validTo = new Date(Date.now() + 90 * DAY).toISOString();
    const grant = (
        erpId: string,
        counterpartyErpId: string,
        percent: number,
        decision: 'approved' | 'rejected' | 'pending',
        justification: string,
    ): { type: string; data: Record<string, unknown> } => ({
        type: 'discountGrant',
        data: {
            erpId,
            counterpartyErpIds: [counterpartyErpId],
            priceTypeCode: 'WHOLESALE',
            percent,
            validTo,
            justification,
            decision,
        },
    });
    const exchangeId = 'e2e-discount-grants-v1';
    await postBatch(exchangeId, [
        grant('e2e-grant-e2e-8', seed.e2eCounterpartyErpId, 8, 'approved', 'e2e seed grant'),
        // The 99% grant on the other counterparty must not leak onto the e2e customer's prices.
        grant('e2e-grant-other-99', seed.otherCounterpartyErpId, 99, 'approved', 'e2e seed grant'),
        // The registry's Rejected filter needs one rejected request.
        grant('e2e-grant-other-3', seed.otherCounterpartyErpId, 3, 'rejected', 'e2e seed grant'),
    ]);
    const run = await waitForRun(exchangeId);
    if (run.status !== 'done' || run.errors.length > 0)
        throw new Error(`Discount grant seed failed: ${JSON.stringify(run.errors)}`);
}

// A pending request for one counterparty, filed like the approvals service would receive it.
export async function seedPendingGrant(counterpartyErpId: string): Promise<void> {
    const exchangeId = 'e2e-pending-grant-v1';
    await postBatch(exchangeId, [
        {
            type: 'discountGrant',
            data: {
                erpId: 'e2e-grant-pending-2',
                counterpartyErpIds: [counterpartyErpId],
                priceTypeCode: 'WHOLESALE',
                percent: 2,
                validTo: new Date(Date.now() + 90 * DAY).toISOString(),
                justification: 'e2e pending grant',
                decision: 'pending',
            },
        },
    ]);
    const run = await waitForRun(exchangeId);
    if (run.status !== 'done' || run.errors.length > 0)
        throw new Error(`Pending grant seed failed: ${JSON.stringify(run.errors)}`);
}
