import { gqlOk } from '../harness/graphql';
import type { SeedTarget } from './master-data-seed';
import { CUSTOMER_PASSWORD } from './fixture-plan';
import { addToSeedPartner } from './partner-seed';

export interface PortalCustomer {
    email: string;
    lastName: string;
    counterpartyErpId: string;
}

const CREATE = `mutation($i: CreateCustomerInput!, $p: String) { createCustomer(input: $i, password: $p) {
    __typename ... on Customer { id } ... on ErrorResult { message } } }`;
const ASSIGN = `mutation($c: ID!, $e: String!) { assignCustomerToCounterparty(customerId: $c, erpId: $e, role: "buyer") }`;

// A portal login needs its counterparty to have a partner, so `partnerMembers` join the seed partner before the customers are bound.
export async function seedPortalCustomers(
    target: SeedTarget,
    token: string,
    customers: PortalCustomer[],
    partnerMembers: string[] = [],
    partnerName?: string,
): Promise<void> {
    const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(target.baseUrl, 'admin-api', query, variables, token);
    const created: { id: string; counterpartyErpId: string }[] = [];
    for (const c of customers) {
        const result = await call<{ createCustomer: { id?: string; message?: string } }>(CREATE, {
            i: { emailAddress: c.email, firstName: 'Access', lastName: c.lastName },
            p: CUSTOMER_PASSWORD,
        });
        if (!result.createCustomer.id)
            throw new Error(`Customer ${c.email}: ${result.createCustomer.message}`);
        created.push({ id: result.createCustomer.id, counterpartyErpId: c.counterpartyErpId });
    }
    if (partnerMembers.length > 0)
        await addToSeedPartner(target, token, partnerMembers, partnerName);
    for (const c of created) await call(ASSIGN, { c: c.id, e: c.counterpartyErpId });
}
