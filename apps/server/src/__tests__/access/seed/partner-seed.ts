import { gqlOk } from '../harness/graphql';
import type { ImportTarget } from './erp-import-seed';

export const SEED_PARTNER_NAME = 'Access seed base';

// A portal login needs its counterparty to have a partner; one base partner holds every counterparty that gets one.
export async function addToSeedPartner(
    target: ImportTarget,
    token: string,
    erpIds: string[],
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
        { n: SEED_PARTNER_NAME },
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
                    name: SEED_PARTNER_NAME,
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
