import { adminApi } from './client';
import {
    CounterpartyBrandCommitmentsDocument,
    type CounterpartyBrandCommitmentsQuery,
} from './generated/graphql';

export type BrandCommitment =
    CounterpartyBrandCommitmentsQuery['counterpartyBrandCommitments'][number];

export async function fetchBrandCommitments(counterpartyId: string): Promise<BrandCommitment[]> {
    return (await adminApi(CounterpartyBrandCommitmentsDocument, { counterpartyId }))
        .counterpartyBrandCommitments;
}
