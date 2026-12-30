import { adminApi } from './client';
import { DeliverySitesDocument, type DeliverySitesQuery } from './generated/graphql';

export type DeliverySite = DeliverySitesQuery['deliverySites'][number];

// Own sites first, then those of the partner's other counterparties.
export async function fetchDeliverySites(counterpartyId: string): Promise<DeliverySite[]> {
    return (await adminApi(DeliverySitesDocument, { counterpartyId })).deliverySites;
}
