import { postBatch, waitForRun } from '../../helpers/api';
import { GRANTS, grantJustification, type GrantKey } from './plan';

// Pending company-wide discount grants, one per price type class; specs find them by their justification.
export async function seedGrants(): Promise<void> {
    const day = 24 * 3600 * 1000;
    const exchangeId = 'e2e-vis-grants-v1';
    await postBatch(
        exchangeId,
        (Object.keys(GRANTS) as GrantKey[]).map(key => ({
            type: 'discountGrant',
            data: {
                erpId: `e2e-vis-grant-${key}`,
                counterpartyErpIds: [],
                priceTypeCode: GRANTS[key].code,
                percent: 1,
                validTo: new Date(Date.now() + 3650 * day).toISOString(),
                justification: grantJustification(key),
                decision: 'pending',
            },
        })),
    );
    const run = await waitForRun(exchangeId);
    if (run.status !== 'done' || run.errors.length > 0)
        throw new Error(`Visibility grant seed failed: ${JSON.stringify(run.errors)}`);
}
