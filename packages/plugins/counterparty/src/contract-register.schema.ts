import gql from 'graphql-tag';

export const contractRegisterSchema = gql`
    type RegisterContract {
        id: ID!
        uuid: String!
        number: String!
        name: String
        counterpartyId: ID!
        counterpartyName: String
        managerErpId: String
        managerName: String
        organizationId: String!
        contractType: String!
        contractKind: String!
        paymentKind: String
        currency: String
        isActive: Boolean!
        autoRenewal: Boolean!
        status: String!
        contractDate: String
        validFrom: String
        validTo: String
        creditLimit: String
        debtDaysLimit: Int
        paymentDelayDays: Int
        scanPresent: Boolean!
        scanConfirmed: Boolean!
        "Download path of the newest scan, null without one"
        scanDownloadUrl: String
        "The settled balance on the contract in the ledger, a decimal string"
        debt: String!
    }

    type RegisterContractList {
        items: [RegisterContract!]!
        totalItems: Int!
    }

    input RegisterContractListOptions {
        take: Int
        skip: Int
        filter: RegisterContractFilterParameter
        sort: RegisterContractSortParameter
    }

    input RegisterContractFilterParameter {
        number: StringOperators
        name: StringOperators
        counterpartyId: StringOperators
        counterpartyName: StringOperators
        managerErpId: StringOperators
        organizationId: StringOperators
        contractType: StringOperators
        contractKind: StringOperators
        paymentKind: StringOperators
        currency: StringOperators
        isActive: BooleanOperators
        autoRenewal: BooleanOperators
        noTerm: BooleanOperators
        scanPresent: BooleanOperators
        scanConfirmed: BooleanOperators
        contractDate: DateOperators
        validFrom: DateOperators
        validTo: DateOperators
        creditLimit: NumberOperators
        debtDaysLimit: NumberOperators
        paymentDelayDays: NumberOperators
        debt: NumberOperators
        _and: [RegisterContractFilterParameter!]
    }

    input RegisterContractSortParameter {
        number: SortOrder
        counterpartyName: SortOrder
        contractDate: SortOrder
        validFrom: SortOrder
        validTo: SortOrder
        creditLimit: SortOrder
        debtDaysLimit: SortOrder
        debt: SortOrder
    }

    extend type Query {
        "Every contract of the counterparties the caller can see, with filters, sort and paging"
        contractsRegister(options: RegisterContractListOptions): RegisterContractList!
    }
`;
