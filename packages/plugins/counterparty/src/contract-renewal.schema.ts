import gql from 'graphql-tag';

export const contractRenewalSchema = gql`
    type ContractAmendment {
        id: ID!
        uuid: String!
        number: String!
        contractId: ID!
        effectiveFrom: String!
        "extension | terms-change | limit-change | other"
        type: String!
        beforeValues: JSON!
        afterValues: JSON!
        reason: String
        createdByAdministratorId: String
        createdAt: DateTime!
        "Attached documents, newest first (the signed additional agreement)"
        files: [ContractFile!]!
    }

    type ExpiringContract {
        id: ID!
        uuid: String!
        number: String!
        name: String
        counterpartyId: ID!
        counterpartyName: String
        organizationId: String!
        contractType: String!
        validFrom: String
        validTo: String!
        status: String!
    }

    type ExpiringContractList {
        items: [ExpiringContract!]!
        totalItems: Int!
    }

    input ExpiringContractListOptions {
        take: Int
        skip: Int
        filter: ExpiringContractFilterParameter
        sort: ExpiringContractSortParameter
    }

    input ExpiringContractFilterParameter {
        number: StringOperators
        name: StringOperators
        counterpartyId: StringOperators
        counterpartyName: StringOperators
        organizationId: StringOperators
        validTo: DateOperators
        contractType: StringOperators
        _and: [ExpiringContractFilterParameter!]
    }

    input ExpiringContractSortParameter {
        number: SortOrder
        name: SortOrder
        counterpartyName: SortOrder
        validTo: SortOrder
    }

    extend type Query {
        "Append-only amendments of a contract the caller can see, newest first"
        contractAmendments(contractId: ID!): [ContractAmendment!]!
        "Live contracts ending within N days (default: the expiring setting) or already ended, of counterparties the caller can see"
        contractsExpiring(
            withinDays: Int
            options: ExpiringContractListOptions
        ): ExpiringContractList!
    }

    extend type Mutation {
        "Extend the term by whole months or to a date; writes one extension amendment"
        renewContract(id: ID!, termMonths: Int, validTo: String): Contract!
    }
`;
