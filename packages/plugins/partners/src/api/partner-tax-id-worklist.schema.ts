import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerTaxIdWorklistApiExtensions: DocumentNode = gql`
    "A counterparty the partner population skips: its tax id is missing or invalid. Fixed in the ERP, never here."
    type TaxIdDefect {
        counterpartyId: ID!
        erpId: String!
        name: String!
        "As stored, unchanged."
        taxId: String!
        "Group name; empty when the counterparty has no group."
        groupName: String!
        "Manager name; empty when the counterparty has no manager."
        managerName: String!
        "EMPTY, WRONG_LENGTH or REPEATED_DIGIT."
        reason: String!
    }

    type TaxIdDefectList {
        items: [TaxIdDefect!]!
        totalItems: Int!
    }

    extend type Query {
        "Counterparties without a valid tax id inside the caller's counterparty scope, at most 50 per page; filter is the counterparty filter builder (a group matches its whole subtree)."
        counterpartiesWithoutTaxId(
            filter: CounterpartyFilterParameter
            take: Int
            skip: Int
        ): TaxIdDefectList!
    }
`;
