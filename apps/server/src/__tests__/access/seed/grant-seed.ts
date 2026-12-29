import { gqlOk } from '../harness/graphql';
import { counterpartyErpId } from './fixture-plan';
import type { SeedTarget } from './master-data-seed';

const DAY = 24 * 3600 * 1000;

// Special terms name a customer, so the grant is requested through the product mutation for one seeded customer; the approvals service decides it.
export async function seedGrantPair(
    target: SeedTarget,
    token: string,
    grant: { key: string; priceTypeCode: string; justification: string },
): Promise<void> {
    const found = await gqlOk<{ counterparties: { items: { id: string }[] } }>(
        target.baseUrl,
        'admin-api',
        'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id } } }',
        { ids: [counterpartyErpId('a-own')] },
        token,
    );
    const counterpartyId = found.counterparties.items[0]?.id;
    if (!counterpartyId) throw new Error('The seeded customer for the grants is missing');
    await gqlOk(
        target.baseUrl,
        'admin-api',
        `mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { __typename } }`,
        {
            i: {
                priceTypeCode: grant.priceTypeCode,
                counterpartyIds: [counterpartyId],
                percent: 1,
                validFrom: new Date().toISOString(),
                validTo: new Date(Date.now() + 30 * DAY).toISOString(),
                justification: grant.justification,
                commitmentLevel: 'own',
                commitmentExceptionReason: 'access matrix seed',
            },
        },
        token,
    );
}
