import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoryTransferSchema: DocumentNode = gql`
    type TerritoryTransferCounterparty {
        counterpartyId: ID!
        erpId: String!
        name: String!
    }

    "Moves counterparties between two territories of one channel; the approval id is the external service's id."
    type TerritoryTransferRequest {
        id: ID!
        "The card of the approval in the approvals service, once it has an approval id."
        approvalUrl: String
        uuid: String!
        number: String!
        fromTerritoryId: ID!
        fromTerritoryName: String!
        toTerritoryId: ID!
        toTerritoryName: String!
        counterparties: [TerritoryTransferCounterparty!]!
        counterpartyCount: Int!
        reason: String!
        effectiveDate: String!
        "draft, submitted, approved, rejected, returned, cancelled or failed."
        status: String!
        requiresApproval: Boolean!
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

    "A move needs an approval when the two territories have different heads."
    type TerritoryTransferPreview {
        requiresApproval: Boolean!
        receivingHeadAdministratorId: ID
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
    }

    input CreateTerritoryTransferInput {
        fromTerritoryId: ID!
        toTerritoryId: ID!
        counterpartyIds: [ID!]!
        reason: String!
        "Calendar day YYYY-MM-DD, not in the past."
        effectiveDate: String!
    }

    input TerritoryTransferListOptions {
        take: Int
        skip: Int
    }

    extend type Query {
        "Requests where the territory is the source or the target, newest first."
        territoryTransferRequests(
            territoryId: ID!
            options: TerritoryTransferListOptions
        ): TerritoryTransferRequestList!
        "Active territories of the channel from every department, by name."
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
        createTerritoryTransferRequest(
            input: CreateTerritoryTransferInput!
        ): TerritoryTransferRequest!
        "Moves at once when one head leads both territories, otherwise sends the request for approval."
        submitTerritoryTransferRequest(id: ID!): TerritoryTransferRequest!
        cancelTerritoryTransferRequest(id: ID!): TerritoryTransferRequest!
    }
`;
