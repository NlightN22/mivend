import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerLifecycleApiExtensions: DocumentNode = gql`
    "The computed commercial relationship state of a partner; the facts behind it are not exposed."
    type PartnerLifecycleState {
        partnerId: ID!
        "new, active, declining, fading, lost or recovered"
        state: String!
        "Calendar day YYYY-MM-DD the partner entered this state"
        since: String!
        methodVersion: Int!
        computedAt: DateTime!
    }

    type PartnerLifecycleRecord {
        id: ID!
        reasonCode: String!
        actionText: String
        comment: String
        "Calendar day YYYY-MM-DD the manager wants to look at the partner again"
        followUpOn: String
        "completed or not-needed once the assignee closed the follow-up task in Work; empty while open"
        followUpOutcome: String
        authorName: String
        createdAt: DateTime!
    }

    type PartnerLifecycleTransition {
        id: ID!
        fromState: String
        toState: String!
        transitionDate: String!
        methodVersion: Int!
        "Newest first"
        records: [PartnerLifecycleRecord!]!
    }

    type PartnerLifecycleTransitionList {
        items: [PartnerLifecycleTransition!]!
        totalItems: Int!
    }

    type PartnerLifecycleReason {
        code: String!
        sortOrder: Int!
    }

    type PartnerLifecycleMethod {
        version: Int!
        isCurrent: Boolean!
        windowDays: Int!
        lostAfterDays: Int!
        newWithinDays: Int!
        decliningPercent: Int!
        recoveredHoldDays: Int!
        note: String
    }

    type PartnerLifecycleRefreshResult {
        "OK, NOT_CONFIGURED, TOO_LARGE or UNAVAILABLE: the analytics answer; nothing is written for a failed batch"
        outcome: String!
        partners: Int!
        changed: Int!
        skippedTooLarge: Int!
    }

    input PartnerLifecycleRecordInput {
        transitionId: ID!
        reasonCode: String!
        actionText: String
        comment: String
        followUpOn: String
    }

    extend type Query {
        "States of the given partners inside the caller's partner scope (ReadPartners); a partner outside it or without a state is absent; at most 200 ids."
        partnerLifecycleStates(partnerIds: [ID!]!): [PartnerLifecycleState!]!
        "Transitions of one partner with the manager records, newest first (ReadPartners and partner scope)."
        partnerLifecycleTransitions(
            partnerId: ID!
            take: Int
            skip: Int
        ): PartnerLifecycleTransitionList!
        partnerLifecycleReasons: [PartnerLifecycleReason!]!
        "Method versions with their parameters, newest first"
        partnerLifecycleMethods: [PartnerLifecycleMethod!]!
    }

    extend type Mutation {
        "Records the reason and action of a manager on a transition (EditPartners, partner write scope); append-only."
        recordPartnerLifecycle(input: PartnerLifecycleRecordInput!): PartnerLifecycleRecord!
        "Recomputes the state of every partner now (ManagePartnerStructure, whole-company scope)."
        refreshPartnerLifecycle: PartnerLifecycleRefreshResult!
    }
`;
