import { adminApi } from './client';
import { DiscountRegistryPageDocument } from './generated/graphql';

export interface ContractRelatedTerms {
    total: number;
    numbers: string[];
}

export async function fetchLiveTermsOfContract(
    contractNumber: string,
    counterpartyId: string,
): Promise<ContractRelatedTerms> {
    const { discountRegistryPage } = await adminApi(DiscountRegistryPageDocument, {
        options: {
            take: 3,
            status: 'active',
            counterpartyId,
            filter: { contract: { eq: contractNumber } },
        },
    });
    return {
        total: discountRegistryPage.totalItems,
        numbers: discountRegistryPage.items.map(i => i.number),
    };
}
