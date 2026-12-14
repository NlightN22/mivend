import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerCommitmentApiExtensions: DocumentNode = gql`
    type PartnerCommitment {
        id: ID!
        uuid: String!
        number: String!
        partnerId: ID!
        "volume | amount"
        kind: String!
        "contract (all products) | brand | category"
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        currency: String
        target: String!
        "target | enforced"
        mode: String!
        validFrom: String!
        validTo: String!
        "draft | effective | cancelled"
        status: String!
        version: Int!
        "Set when the commitment was carried over with a counterparty that changed partner"
        carriedFromNumber: String
        "Needs action; given by reads only, null on a mutation result"
        warnings: PartnerCommitmentWarnings
    }

    type PartnerCommitmentWarnings {
        "Other commitments in effect for the same kind, products, currency and an overlapping period"
        overlapsNumbers: [String!]!
        "Null when the caller does not see every counterparty"
        underDistributed: Boolean
    }

    type PartnerCommitmentContractPart {
        id: ID!
        contractId: ID!
        contractName: String!
        contractNumber: String!
        contractActive: Boolean!
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        target: String!
        "Null means the period of the partner commitment"
        validFrom: String
        validTo: String
        contractCommitmentId: ID
        fact: CommitmentConsumption!
    }

    type PartnerCommitmentCounterpartyPart {
        id: ID!
        counterpartyId: ID!
        counterpartyName: String!
        "False when the counterparty left the partner: the part no longer counts"
        linked: Boolean!
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        target: String!
        distributed: String!
        undistributed: String!
        "Above the target is allowed and only reported"
        surplus: String!
        fact: CommitmentConsumption!
        contracts: [PartnerCommitmentContractPart!]!
    }

    type PartnerCommitmentTree {
        commitment: PartnerCommitment!
        "Some counterparties are outside the caller's visibility: their parts and every total are withheld"
        partiallyVisible: Boolean!
        distributed: String
        undistributed: String
        surplus: String
        "Sales of all counterparties for the days they belonged to the partner; states also NOT_EFFECTIVE, UNAVAILABLE, TOO_LARGE, HIDDEN, INACTIVE"
        fact: CommitmentConsumption!
        parts: [PartnerCommitmentCounterpartyPart!]!
    }

    input CreatePartnerCommitmentInput {
        partnerId: ID!
        kind: String!
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        currency: String
        target: String!
        mode: String!
        validFrom: String!
        validTo: String!
    }

    input UpdatePartnerCommitmentInput {
        id: ID!
        expectedVersion: Int!
        scope: String
        brandManufacturerId: String
        productCategoryId: String
        target: String
        mode: String
        validFrom: String
        validTo: String
    }

    input PartnerCommitmentContractPartInput {
        contractId: ID!
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        target: String!
        validFrom: String
        validTo: String
    }

    input PartnerCommitmentCounterpartyPartInput {
        counterpartyId: ID!
        scope: String!
        brandManufacturerId: String
        productCategoryId: String
        target: String!
        contracts: [PartnerCommitmentContractPartInput!]!
    }

    input PartnerCommitmentDistributionInput {
        id: ID!
        expectedVersion: Int!
        "The whole tree; a part left out is removed"
        parts: [PartnerCommitmentCounterpartyPartInput!]!
        "Required for a commitment in effect when a contract commitment changes (recorded as an amendment)"
        reason: String
    }

    extend type Query {
        partnerCommitments(partnerId: ID!): [PartnerCommitment!]!
        partnerCommitment(id: ID!): PartnerCommitmentTree
    }

    extend type Mutation {
        createPartnerCommitment(input: CreatePartnerCommitmentInput!): PartnerCommitment!
        updatePartnerCommitment(input: UpdatePartnerCommitmentInput!): PartnerCommitment!
        savePartnerCommitmentDistribution(
            input: PartnerCommitmentDistributionInput!
        ): PartnerCommitment!
        activatePartnerCommitment(
            id: ID!
            expectedVersion: Int!
            reason: String
        ): PartnerCommitment!
        cancelPartnerCommitment(id: ID!, expectedVersion: Int!, reason: String): PartnerCommitment!
    }
`;
