import gql from 'graphql-tag';

export const contractCommitmentSchema = gql`
    type CommitmentLeftOutAmount {
        currency: String!
        amount: String!
    }

    "What a weight commitment could not count"
    type CommitmentLeftOut {
        "Sales rows of goods without a unit weight"
        lines: Int!
        amounts: [CommitmentLeftOutAmount!]!
        "Sales documents not yet received from the ERP, so their contract is unknown"
        unknownDocuments: Int!
    }

    type CommitmentConsumption {
        "OK | AWAITING_ERP | NO_TERM | INACTIVE | NOT_READ (a write result); the figures are set only for OK"
        state: String!
        consumed: String
        remaining: String
        percent: String
        "Weight commitments only; null when everything was counted"
        leftOut: CommitmentLeftOut
    }

    type ContractCommitment {
        id: ID!
        uuid: String!
        number: String!
        contractId: ID!
        "Set for a part of a partner commitment: it is changed only there"
        partnerCommitmentId: ID
        "volume (stock units) | amount | weight (kilograms)"
        kind: String!
        "contract | brand | category"
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        target: String!
        "target | enforced"
        mode: String!
        validFrom: String
        validTo: String
        effectiveFrom: String
        effectiveTo: String
        currency: String
        isActive: Boolean!
        consumption: CommitmentConsumption!
    }

    type CommitmentTotal {
        kind: String!
        currency: String
        commitmentCount: Int!
        contractCount: Int!
        target: String!
        consumed: String!
        remaining: String!
        percent: String!
    }

    type CounterpartyCommitments {
        totals: [CommitmentTotal!]!
        items: [ContractCommitment!]!
        incomplete: Boolean!
    }

    input CreateContractCommitmentInput {
        contractId: ID!
        kind: String!
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        target: String!
        mode: String!
        validFrom: String
        validTo: String
        "Required: a commitment changes the contract terms and is recorded as an amendment"
        reason: String
    }

    input UpdateContractCommitmentInput {
        id: ID!
        kind: String
        scope: String
        brandManufacturerId: String
        productCategoryId: String
        target: String
        mode: String
        "Both ends or none; both null returns the period to the contract term"
        validFrom: String
        validTo: String
        isActive: Boolean
        reason: String
    }

    extend type Query {
        contractCommitments(contractId: ID!): [ContractCommitment!]!
        counterpartyCommitments(counterpartyId: ID!): CounterpartyCommitments!
    }

    extend type Mutation {
        createContractCommitment(input: CreateContractCommitmentInput!): ContractCommitment!
        updateContractCommitment(input: UpdateContractCommitmentInput!): ContractCommitment!
        deactivateContractCommitment(id: ID!, reason: String): ContractCommitment!
    }
`;
