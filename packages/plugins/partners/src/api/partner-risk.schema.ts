import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerRiskApiExtensions: DocumentNode = gql`
    type PartnerRiskEvent {
        id: ID!
        "calculated, raise, lower or expiry"
        kind: String!
        "calculation, manager, security or schedule"
        source: String!
        fromLevel: String!
        toLevel: String!
        "Calendar day YYYY-MM-DD the raise ends"
        until: String
        reason: String
        actorName: String
        createdAt: DateTime!
    }

    type PartnerRisk {
        partnerId: ID!
        "low, medium or high; the worse of the calculated and the expert level, lowered only by a person"
        effectiveLevel: String!
        calculatedLevel: String!
        expertLevel: String
        "Calendar day YYYY-MM-DD the expert level ends"
        expertUntil: String
        "manager or security: who set the running expert level; a security raise is lowered only by security"
        expertSetBy: String
        "Newest first"
        events: [PartnerRiskEvent!]!
    }

    type PartnerBlock {
        id: ID!
        uuid: String!
        number: String!
        partnerId: ID!
        "manager, head or security"
        level: String!
        setByName: String
        setAt: DateTime!
        reason: String!
        removedByName: String
        removedByLevel: String
        removedAt: DateTime
        removalReason: String
        active: Boolean!
        "Whether the caller may remove it now"
        canRemove: Boolean!
    }

    type PartnerBlockList {
        "The level a block set by the caller gets; empty when the caller may not set one"
        mySetLevel: String
        "Newest first, removed ones stay as history"
        items: [PartnerBlock!]!
    }

    type PartnerRiskRule {
        ruleKey: String!
        value: String!
    }

    extend type Query {
        partnerRisk(partnerId: ID!): PartnerRisk!
        partnerBlocks(partnerId: ID!, take: Int): PartnerBlockList!
        partnerRiskRules: [PartnerRiskRule!]!
    }

    extend type Mutation {
        raisePartnerRisk(
            partnerId: ID!
            level: String!
            until: String
            reason: String!
        ): PartnerRisk!
        lowerPartnerRisk(partnerId: ID!, level: String!, reason: String!): PartnerRisk!
        recalculatePartnerRisk(partnerId: ID!): PartnerRisk!
        setPartnerBlock(partnerId: ID!, reason: String!): PartnerBlock!
        removePartnerBlock(blockId: ID!, reason: String!): PartnerBlock!
        updatePartnerRiskRule(ruleKey: String!, value: Float!): PartnerRiskRule!
    }
`;
