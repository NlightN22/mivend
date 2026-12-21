import { adminApi } from './client';
import { CustomerCardFactsDocument, type CustomerCardFactsQuery } from './generated/graphql';

export type CustomerCardFacts = NonNullable<CustomerCardFactsQuery['counterparty']>;

export async function fetchCustomerCardFacts(
    counterpartyId: string,
): Promise<CustomerCardFacts | null> {
    const result = await adminApi(CustomerCardFactsDocument, { id: counterpartyId });
    return result.counterparty ?? null;
}
