import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerPopulationApiExtensions: DocumentNode = gql`
    type PartnerPopulationApplyResult {
        "Partners created in this call."
        written: Int!
        counterpartiesLinked: Int!
        "Components left alone because a counterparty was linked meanwhile."
        skipped: Int!
        "Components of this preview not attempted yet; read the preview again before the next call."
        remaining: Int!
        "Components above the structure cap (1000 counterparties): never written, left for manual structure work."
        tooLarge: Int!
        "Counterparties of the group subtree without a valid tax id: skipped, never turned into partners."
        withoutValidTaxId: Int!
    }

    type PartnerPopulationRollbackResult {
        rolledBack: Int!
        "Partners that changed between the selection and the lock."
        skipped: Int!
        "Untouched populated partners still to roll back."
        remaining: Int!
        "Populated partners kept because they were changed after the population."
        touched: Int!
        "Untouched populated partners above the cap: not rolled back."
        tooLarge: Int!
    }

    extend type Mutation {
        "Creates the partners the preview counts for the group (groupErpId and all its subgroups; only counterparties with a valid tax id), at most maxComponents per call, whole-company scope (ManagePartnerStructure). Refused unless confirmPartners equals the preview's partnersToCreate (all components, including the tooLarge ones that are skipped, not writable)."
        applyPartnerPopulation(
            groupErpId: String!
            sizeLimit: Int
            maxComponents: Int!
            confirmPartners: Int!
        ): PartnerPopulationApplyResult!
        "Closes the links and inactivates the populated partners nothing touched since (ManagePartnerStructure)."
        rollbackPartnerPopulation(maxPartners: Int!): PartnerPopulationRollbackResult!
    }
`;
