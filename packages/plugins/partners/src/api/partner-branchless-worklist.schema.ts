import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerBranchlessWorklistApiExtensions: DocumentNode = gql`
    "An active counterparty no branch rule resolved: invisible to branch-scoped roles until a branch is assigned."
    type BranchlessCounterparty {
        counterpartyId: ID!
        erpId: String!
        name: String!
        taxId: String!
        "Current partner; null when the counterparty has none."
        partnerId: ID
        partnerNumber: String!
        partnerName: String!
        "Responsible manager of the partner; empty when there is none."
        responsibleName: String!
    }

    type BranchlessCounterpartyList {
        items: [BranchlessCounterparty!]!
        totalItems: Int!
    }

    extend type Query {
        "Active counterparties without a branch inside the caller's counterparty scope (ReadPartners and ReadCounterparty), by name, at most 50 per page. Assigned with setCounterpartyBranchOverride."
        counterpartiesWithoutBranch(
            filter: CounterpartyFilterParameter
            take: Int
            skip: Int
        ): BranchlessCounterpartyList!
    }
`;
