import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerStructureApiExtensions: DocumentNode = gql`
    "A partner named in a log row; number and name are empty when the reader cannot see the partner."
    type PartnerStructureLogPartner {
        id: ID!
        number: String
        name: String
    }

    "One audited structure operation; reasons are written by the person who did it."
    type PartnerStructureLogEntry {
        id: ID!
        uuid: String!
        "move, split, merge or review-resolve."
        operation: String!
        reason: String!
        actorAdministratorId: ID
        "Calendar day YYYY-MM-DD the change counts from."
        effectiveDate: String!
        partnerIds: [ID!]!
        "The same partners in the same order, with number and name where visible."
        partners: [PartnerStructureLogPartner!]!
        counterpartyIds: [ID!]!
        createdAt: DateTime!
    }

    type PartnerStructureLogList {
        items: [PartnerStructureLogEntry!]!
        totalItems: Int!
    }

    extend type Query {
        "History of the structure operations that touched the partner (ManagePartnerStructure)."
        partnerStructureLog(partnerId: ID!, take: Int, skip: Int): PartnerStructureLogList!
    }

    extend type Mutation {
        "Changes count from today. Refused when it would leave the source partner without a counterparty. Returns the target."
        movePartnerCounterparty(counterpartyId: ID!, toPartnerId: ID!, reason: String!): Partner!
        "Moves the listed counterparties to a new partner owned by the same manager. Returns the new partner."
        splitPartner(
            partnerId: ID!
            counterpartyIds: [ID!]!
            newName: String!
            reason: String!
        ): Partner!
        "Moves every counterparty of the source to the target and retires the source; its id then resolves to the target. Returns the target."
        mergePartners(sourcePartnerId: ID!, targetPartnerId: ID!, reason: String!): Partner!
        resolvePartnerReview(partnerId: ID!, reason: String!): Partner!
    }
`;
