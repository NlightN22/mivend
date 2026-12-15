import gql from 'graphql-tag';

export const contractEditSchema = gql`
    type Contract {
        id: ID!
        uuid: String!
        number: String!
        version: Int!
        erpId: String
        awaitingErp: Boolean!
        counterpartyId: ID!
        name: String
        organizationId: String!
        priceTypeId: String!
        currency: String
        contractKind: String!
        contractType: String!
        paymentKind: String
        paymentDelayDays: Int
        brandManufacturerId: String
        isActive: Boolean!
        contractDate: String
        settlementMode: String
        validFrom: String
        validTo: String
        status: String!
        creditLimit: String
        effectiveCreditLimit: String
        debtDaysLimit: Int
        controlledIndividually: Boolean
        isCustomerContract: Boolean
    }

    input CreateContractInput {
        counterpartyId: ID!
        name: String!
        organizationId: String!
        contractDate: String!
        validFrom: String!
        validTo: String!
        priceTypeId: String!
        paymentKind: String!
        contractType: String!
        contractKind: String!
        settlementMode: String!
        currency: String!
        paymentDelayDays: Int
        brandManufacturerId: String
        isActive: Boolean
    }

    input UpdateContractInput {
        id: ID!
        expectedVersion: Int
        counterpartyId: ID
        name: String
        organizationId: String
        contractDate: String
        validFrom: String
        validTo: String
        priceTypeId: String
        paymentKind: String
        contractKind: String
        settlementMode: String
        currency: String
        paymentDelayDays: Int
        brandManufacturerId: String
        isActive: Boolean
        "Required when any term changes; stored on the amendment"
        reason: String
    }

    extend type Query {
        contracts(counterpartyId: ID!): [Contract!]!
        contract(id: ID!): Contract
        "Contract type values configured as outside the credit figures"
        nonCreditContractTypes: [String!]!
    }

    extend type Mutation {
        createContract(input: CreateContractInput!): Contract!
        updateContract(input: UpdateContractInput!): Contract!
    }
`;
