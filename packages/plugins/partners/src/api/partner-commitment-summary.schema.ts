import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerCommitmentSummaryApiExtensions: DocumentNode = gql`
    type PartnerCommitmentSummary {
        partnerId: ID!
        "CRITICAL > BEHIND > UNKNOWN > ON_TRACK > GRACE; UNKNOWN never looks like ON_TRACK"
        worstState: String!
        "The visible counterparty with the worst state, for the link to its card"
        worstCounterpartyId: ID!
        "The lowest ratio among the judged commitments"
        worstRatio: String
        counts: CommitmentShortfallCounts!
        "The oldest evaluation among the visible commitments"
        evaluatedAt: DateTime
        "A weight commitment left goods out of its figure"
        hasLeftOut: Boolean!
        counterpartiesWithCommitments: Int!
        counterpartiesVisible: Int!
        "Some open counterparties of the partner are outside the caller's visibility, so the figures are partial"
        partiallyVisible: Boolean!
    }

    extend type Query {
        "Commitment lag per partner over its visible open counterparties (ReadPartners and ReadCounterparty); a partner outside the caller's scope or without a live commitment is absent; at most 50 ids."
        partnerCommitmentSummaries(partnerIds: [ID!]!): [PartnerCommitmentSummary!]!
    }
`;
