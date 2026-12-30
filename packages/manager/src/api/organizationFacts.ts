import { adminApi } from './client';
import { SetOrganizationContractFactsDocument } from './generated/graphql';

export interface OrganizationContractFacts {
    signerBasis: string | null;
    email: string | null;
}

export async function saveOrganizationContractFacts(
    erpId: string,
    facts: { signerBasis: string; email: string },
): Promise<OrganizationContractFacts> {
    const result = await adminApi(SetOrganizationContractFactsDocument, { erpId, ...facts });
    return {
        signerBasis: result.setOrganizationContractFacts.signerBasis ?? null,
        email: result.setOrganizationContractFacts.email ?? null,
    };
}
