import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoryTransferSchema: DocumentNode = gql`
    type TerritoryTransferCounterparty {
        counterpartyId: ID!
        erpId: String!
        name: String!
    }

    type TerritoryTransferPartner {
        partnerId: ID!
        partnerUuid: String!
        "Null outside the caller's partner scope."
        number: String
        name: String
    }

    type TerritoryTransferProduct {
        id: ID!
        erpId: String
        name: String!
    }

    "Moves counterparties or a product range between two territories of one channel; the approval id is the external service's id."
    type TerritoryTransferRequest {
        id: ID!
        "The card of the approval in the approvals service, once it has an approval id."
        approvalUrl: String
        uuid: String!
        number: String!
        "counterparty or product."
        kind: String!
        "Product kind: the size of the moved range."
        productCount: Int!
        "Product kind: the moved products shown on the approval card, at most 500."
        products: [TerritoryTransferProduct!]!
        "Product kind: the customers of both territories on the day."
        affectedCustomerCount: Int!
        fromTerritoryId: ID!
        fromTerritoryName: String!
        toTerritoryId: ID!
        toTerritoryName: String!
        "The partners that move; empty on a request made before the write switch, which cannot be applied."
        partners: [TerritoryTransferPartner!]!
        partnerCount: Int!
        "The customers behind the partners on the request day, as information."
        counterparties: [TerritoryTransferCounterparty!]!
        counterpartyCount: Int!
        reason: String!
        effectiveDate: String!
        "draft, submitted, approved, rejected, returned, cancelled or failed."
        status: String!
        approvalId: String
        statusReason: String
        initiatorAdministratorId: ID!
        receivingHeadAdministratorId: ID
        createdAt: DateTime!
    }

    type TerritoryTransferRequestList {
        items: [TerritoryTransferRequest!]!
        totalItems: Int!
    }

    "Every move goes to the approvals service; the head of the target territory decides."
    type TerritoryTransferPreview {
        "The day the members would move: the start of the next plan period."
        effectiveDate: String!
        receivingHeadAdministratorId: ID!
        receivingHeadName: String
    }

    "A territory a transfer may go to: only what the picker shows."
    type TerritoryTransferTarget {
        id: ID!
        name: String!
        departmentName: String
        headAdministratorId: ID!
    }

    type TerritoryTransferTargetList {
        items: [TerritoryTransferTarget!]!
        totalItems: Int!
    }

    input TerritoryTransferTargetOptions {
        take: Int
        skip: Int
        search: String
        "primary (default) or product."
        type: String
    }

    input CreateTerritoryTransferInput {
        fromTerritoryId: ID!
        toTerritoryId: ID!
        partnerIds: [ID!]!
        reason: String!
    }

    input TerritoryTransferListOptions {
        take: Int
        skip: Int
    }

    type TerritoryProductTransferProduct {
        id: ID!
        erpId: String
        name: String!
    }

    type TerritoryProductTransferCustomer {
        counterpartyId: ID!
        erpId: String!
        name: String!
        hasPrimary: Boolean!
    }

    type TerritoryProductTransferCustomers {
        "Customers of the source only: the moved products fall back to their primary manager."
        fallbackCount: Int!
        fallbackWithoutPrimary: Int!
        "The first of them, the ones without a primary territory first."
        fallback: [TerritoryProductTransferCustomer!]!
        movingCount: Int!
        gainingCount: Int!
    }

    "What stops a product transfer; the code is translated by the client."
    type TerritoryProductTransferBlocker {
        code: String!
        count: Int!
    }

    type TerritoryProductTransferPreview {
        effectiveDate: String!
        receivingHeadAdministratorId: ID!
        receivingHeadName: String
        productCount: Int!
        "The first moved products by name, at most 50."
        products: [TerritoryProductTransferProduct!]!
        customers: TerritoryProductTransferCustomers!
        blockers: [TerritoryProductTransferBlocker!]!
        conflicts: [TerritoryProductConflict!]!
    }

    input TerritoryProductTransferInput {
        fromTerritoryId: ID!
        toTerritoryId: ID!
        "The products of the source range any of these filters matches."
        selection: [TerritoryProductRuleFilterInput!]!
    }

    input CreateTerritoryProductTransferInput {
        fromTerritoryId: ID!
        toTerritoryId: ID!
        selection: [TerritoryProductRuleFilterInput!]!
        reason: String!
    }

    extend type Query {
        territoryProductTransferPreview(
            input: TerritoryProductTransferInput!
        ): TerritoryProductTransferPreview!
        "Requests where the territory is the source or the target, newest first."
        territoryTransferRequests(
            territoryId: ID!
            options: TerritoryTransferListOptions
        ): TerritoryTransferRequestList!
        "Active territories of the channel and type from every department, by name."
        territoryTransferTargets(
            channelId: ID!
            options: TerritoryTransferTargetOptions
        ): TerritoryTransferTargetList!
        territoryTransferPreview(
            fromTerritoryId: ID!
            toTerritoryId: ID!
        ): TerritoryTransferPreview!
    }

    extend type Mutation {
        createTerritoryProductTransferRequest(
            input: CreateTerritoryProductTransferInput!
        ): TerritoryTransferRequest!
        createTerritoryTransferRequest(
            input: CreateTerritoryTransferInput!
        ): TerritoryTransferRequest!
        "Sends the request to the approvals service; its result, automatic or not, moves the members."
        submitTerritoryTransferRequest(id: ID!): TerritoryTransferRequest!
        cancelTerritoryTransferRequest(id: ID!): TerritoryTransferRequest!
    }
`;
