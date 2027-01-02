import { adminApi } from './client';
import {
    BranchlessCounterpartiesPageDocument,
    SetCounterpartyBranchOverrideDocument,
    type BranchlessCounterpartiesPageQuery,
    type CounterpartyFilterParameter,
} from './generated/graphql';

export type BranchlessItem =
    BranchlessCounterpartiesPageQuery['counterpartiesWithoutBranch']['items'][number];

export async function fetchBranchlessCounterparties(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<BranchlessCounterpartiesPageQuery['counterpartiesWithoutBranch']> {
    return (
        await adminApi(BranchlessCounterpartiesPageDocument, {
            filter: filter as CounterpartyFilterParameter,
            take,
            skip,
        })
    ).counterpartiesWithoutBranch;
}

export async function assignCounterpartyBranch(
    counterpartyId: string,
    branchId: string,
): Promise<void> {
    await adminApi(SetCounterpartyBranchOverrideDocument, { counterpartyId, branchId });
}
