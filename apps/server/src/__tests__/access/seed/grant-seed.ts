import { postBatch, type ImportTarget } from './erp-import-seed';

const DAY = 24 * 3600 * 1000;

// The registry row of a company-wide grant as the approvals service reports it.
export async function seedGrantPair(
    target: ImportTarget,
    grant: { key: string; priceTypeCode: string; justification: string },
): Promise<void> {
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
}
