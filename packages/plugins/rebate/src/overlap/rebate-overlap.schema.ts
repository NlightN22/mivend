import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateOverlapSchema: DocumentNode = gql`
    type RebateOverlapDocument {
        "'agreement' or 'program'."
        kind: String!
        uuid: String!
        number: String!
        "The most the document can pay; null when it has no limit."
        maxAmount: Float
    }

    "The set of overlapping rebates of one partner that a filing would hold."
    type RebateOverlapPreview {
        partnerUuid: String!
        currency: String!
        documents: [RebateOverlapDocument!]!
        "Sum of the maximum amounts; null when any document has none, never zero."
        totalPayout: Float
        "The ceiling of the total rate set by the templates."
        templateMaxRatePercent: Float
        suggestedMode: String!
    }

    type RebateOverlapApproval {
        uuid: String!
        number: String!
        "'approval', 'approved', 'rejected', 'cancelled' or 'superseded'."
        status: String!
        "'largest-benefit', 'stacking', 'priority' or 'cap'."
        mode: String!
        capPercent: Float
        priority: [String!]!
        documents: [RebateOverlapDocument!]!
        currency: String!
        totalPayout: Float
    }

    input RequestRebateOverlapInput {
        partnerUuid: String!
        "'agreement' or 'program'."
        kind: String!
        uuid: String!
        mode: String!
        capPercent: Float
        "Document keys (kind:uuid), first wins."
        priority: [String!]
    }

    extend type Query {
        rebateOverlapPreview(
            partnerUuid: String!
            kind: String!
            uuid: String!
        ): RebateOverlapPreview
        rebateOverlapsOfPartner(partnerUuid: String!): [RebateOverlapApproval!]!
    }

    extend type Mutation {
        requestRebateOverlapApproval(input: RequestRebateOverlapInput!): RebateOverlapApproval!
    }
`;
