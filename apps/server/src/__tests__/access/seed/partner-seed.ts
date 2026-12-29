import { gqlOk } from '../harness/graphql';
import type { SeedTarget } from './master-data-seed';

export const SEED_PARTNER_NAME = 'Access seed base';
export const GAP_PARTNER_NAME = 'Access gap base';

// A portal login needs its counterparty to have a partner; one base partner holds every counterparty that gets one.
export async function addToSeedPartner(
    target: SeedTarget,
    token: string,
    erpIds: string[],
    partnerName: string = SEED_PARTNER_NAME,
): Promise<void> {
    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(target.baseUrl, 'admin-api', query, variables, token);
    const found = await call<{ counterparties: { items: { id: string; erpId: string }[] } }>(
        'query($ids: [String!]) { counterparties(options: { take: 100, erpIds: $ids }) { items { id erpId } } }',
        { ids: erpIds },
    );
    const idOf = (erpId: string): string => {
        const item = found.counterparties.items.find(i => i.erpId === erpId);
        if (!item) throw new Error(`Counterparty ${erpId} was not imported`);
        return item.id;
    };
    const existing = await call<{ partners: { items: { id: string }[] } }>(
        'query($n: String!) { partners(options: { take: 2, filter: { name: { eq: $n } } }) { items { id } } }',
        { n: partnerName },
    );
    let partnerId = existing.partners.items[0]?.id;
    const rest = partnerId ? erpIds : erpIds.slice(1);
    if (!partnerId) {
        const me = await call<{ activeAdministrator: { id: string } }>(
            '{ activeAdministrator { id } }',
        );
        const created = await call<{ createPartner: { id: string } }>(
            'mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }',
            {
                i: {
                    counterpartyId: idOf(erpIds[0]),
                    name: partnerName,
                    responsibleAdministratorId: me.activeAdministrator.id,
                },
            },
        );
        partnerId = created.createPartner.id;
    }
    for (const erpId of rest) {
        await call(
            'mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }',
            { p: partnerId, c: idOf(erpId) },
        );
    }
}

// Prices of the orders follow the partner's price type (#530); the seed partner is priced at RETAIL, the type of the seeded catalog.
export async function priceSeedPartner(target: SeedTarget, token: string): Promise<void> {
    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(target.baseUrl, 'admin-api', query, variables, token);
    const partners = await call<{ partners: { items: { id: string }[] } }>(
        'query($n: String!) { partners(options: { take: 2, filter: { name: { eq: $n } } }) { items { id } } }',
        { n: SEED_PARTNER_NAME },
    );
    const types = await call<{ priceTypes: { id: string; code: string }[] }>(
        '{ priceTypes { id code } }',
    );
    const partnerId = partners.partners.items[0]?.id;
    const typeId = types.priceTypes.find(t => t.code === 'RETAIL')?.id;
    if (!partnerId || !typeId)
        throw new Error('The seed partner or the RETAIL price type is missing');
    await call(
        'mutation($p: ID!, $t: ID!) { setPartnerPriceType(partnerId: $p, priceTypeId: $t, reason: "Access seed prices") { id } }',
        { p: partnerId, t: typeId },
    );
}
