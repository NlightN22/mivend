import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const contractDefectApiExtensions: DocumentNode = gql`
    "One rule of the contract defect registry; the client translates the label by its code."
    type ContractDefectRule {
        code: String!
        labelKey: String!
    }

    "A live contract that breaks at least one registry rule."
    type ContractDefect {
        contractId: ID!
        contractUuid: String!
        number: String!
        counterpartyId: ID!
        counterpartyName: String
        partnerId: ID
        partnerName: String
        organizationId: String!
        organizationName: String
        validFrom: String
        validTo: String
        managerId: ID
        managerName: String
        ruleCodes: [String!]!
    }

    type ContractDefectList {
        items: [ContractDefect!]!
        totalItems: Int!
    }

    input ContractDefectFilterParameter {
        "in/notIn over rule codes; an unknown code is refused"
        rule: StringOperators
        organizationId: StringOperators
        managerId: StringOperators
        "gte/lte/gt/lt (date); a contract without a term never matches a range"
        validTo: DateOperators
        number: StringOperators
        _and: [ContractDefectFilterParameter!]
    }

    input ContractDefectSort {
        termEnd: SortOrder
        number: SortOrder
    }

    input ContractDefectListOptions {
        filter: ContractDefectFilterParameter
        sort: ContractDefectSort
        take: Int
        skip: Int
    }

    extend type Query {
        "The contract defect registry, for filter options and labels."
        contractDefectRules: [ContractDefectRule!]!
        "Live contracts that break a registry rule, inside the caller's counterparty scope (ReadCounterparty), at most 50 per page, ordered by term end unless sorted."
        contractDefects(options: ContractDefectListOptions): ContractDefectList!
    }
`;
