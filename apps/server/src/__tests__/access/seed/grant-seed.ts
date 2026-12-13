import { gqlOk } from '../harness/graphql';
import type { SeedTarget } from './master-data-seed';

const DAY = 24 * 3600 * 1000;

// A company-wide grant is requested through the product mutation, as a manager would; the approvals service decides it.
export async function seedGrantPair(
    target: SeedTarget,
    token: string,
    grant: { key: string; priceTypeCode: string; justification: string },
): Promise<void> {
    await gqlOk(
        target.baseUrl,
        'admin-api',
        `mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { __typename } }`,
        {
            i: {
                priceTypeCode: grant.priceTypeCode,
                percent: 1,
                validFrom: new Date().toISOString(),
                validTo: new Date(Date.now() + 30 * DAY).toISOString(),
                justification: grant.justification,
                commitmentExceptionReason: 'access matrix seed',
            },
        },
        token,
    );
}
