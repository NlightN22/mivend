import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const commitmentFulfilmentSchema: DocumentNode = gql`
    "The latest daily judgement of a commitment (#469); the figures stay from the last read when the state is UNAVAILABLE or STALE"
    type CommitmentFulfilment {
        "GRACE | ON_TRACK | BEHIND | CRITICAL | UNAVAILABLE | STALE"
        state: String!
        unreachable: Boolean!
        "consumed / planToDate; null inside the grace period"
        ratio: String
        consumed: String
        planToDate: String
        projected: String
        evaluatedAt: DateTime!
    }

    type CommitmentShortfallCounts {
        grace: Int!
        onTrack: Int!
        behind: Int!
        critical: Int!
        unreachable: Int!
        "Unread, stale or not yet evaluated commitments"
        unknown: Int!
    }

    type CommitmentShortfallSummary {
        counterpartyId: ID!
        "CRITICAL > BEHIND > UNKNOWN > ON_TRACK > GRACE; UNKNOWN never looks like ON_TRACK"
        worstState: String!
        worstRatio: String
        counts: CommitmentShortfallCounts!
        "The oldest evaluation among the counterparty's commitments"
        evaluatedAt: DateTime
    }

    extend type ContractCommitment {
        "Null until the worker has judged the commitment; needs ReadCounterparty"
        fulfilment: CommitmentFulfilment
    }

    extend type Query {
        "A counterparty the caller cannot see, or without a live commitment, is absent; at most 200 ids"
        commitmentShortfallSummary(counterpartyIds: [ID!]!): [CommitmentShortfallSummary!]!
    }
`;
