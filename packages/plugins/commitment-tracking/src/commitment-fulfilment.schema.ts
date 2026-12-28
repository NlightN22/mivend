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
        "Needed and actual consumption per day"
        paceRequired: String
        paceActual: String
        "Projected end-of-period fulfilment as a share of the target (the actual pace carried to the end date)"
        forecastRatio: String
        evaluatedAt: DateTime!
        "limits-zeroed | terminated | kept: what the manager decided for an unreachable commitment, null while open"
        decisionResolution: String
        decisionReason: String
        decidedAt: DateTime
        "Weight commitments: what the last evaluation could not count"
        leftOut: CommitmentLeftOut
    }

    "The last judgement of a commitment in one calendar month (#538)"
    type CommitmentCutoff {
        "First day of the month, YYYY-MM-DD"
        month: String!
        "The business day of the judgement, YYYY-MM-DD"
        cutoffDate: String!
        state: String!
        ratio: String
        consumed: String!
        planToDate: String!
        projected: String!
    }

    type CommitmentDecision {
        resolution: String!
        reason: String
        decidedAt: DateTime!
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
        "A weight commitment left goods out of its figure"
        hasLeftOut: Boolean!
    }

    type CounterpartyBrandCommitment {
        "contract | brand | category: the scope of the commitments rolled up here"
        scope: String!
        brandManufacturerId: String
        brandName: String
        productCategoryId: String
        "volume | amount | weight; sums are never mixed across kind or currency"
        kind: String!
        currency: String!
        target: String!
        "Shipped sales net of returns"
        consumed: String!
        "Sum of what each commitment still lacks"
        remaining: String!
        worstState: String!
        worstRatio: String
        counts: CommitmentShortfallCounts!
        commitments: Int!
        evaluatedAt: DateTime
        "A weight commitment left goods out of its figure"
        hasLeftOut: Boolean!
    }

    extend type ContractCommitment {
        "Null until the worker has judged the commitment; needs ReadCounterparty"
        fulfilment: CommitmentFulfilment
        "The last 12 monthly cut-offs, oldest first; needs ReadCounterparty"
        cutoffs: [CommitmentCutoff!]!
    }

    extend type Mutation {
        "Records the decision on an unreachable commitment (needs ManageContracts); the same decision twice is idempotent, another one is refused. Zeroing limits and terminating go through their own flows"
        decideCommitment(
            commitmentId: ID!
            resolution: String!
            reason: String
        ): CommitmentDecision!
    }

    extend type Query {
        "A counterparty the caller cannot see, or without a live commitment, is absent; at most 200 ids"
        commitmentShortfallSummary(counterpartyIds: [ID!]!): [CommitmentShortfallSummary!]!
        "Live commitments of all the counterparty's contracts rolled up per brand (needs ReadCounterparty); a counterparty the caller cannot see gives an empty list"
        counterpartyBrandCommitments(counterpartyId: ID!): [CounterpartyBrandCommitment!]!
    }
`;
