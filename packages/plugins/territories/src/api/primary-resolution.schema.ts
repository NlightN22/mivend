import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const primaryResolutionSchema: DocumentNode = gql`
    type PrimaryResolutionCounts {
        partnersWithTwoOpenPrimaries: Int!
        openPrimaryRows: Int!
    }

    type PrimaryResolutionRuleTotal {
        "1 owner, 2 counterparty managers by turnover, 3 counterparty group, 4 default segment."
        rule: Int!
        partners: Int!
    }

    type PrimaryResolutionRow {
        partnerId: ID!
        keptTerritoryId: ID
        closedTerritoryId: ID
        rule: Int
        "Decided without turnover because the analytics service did not answer."
        degraded: Boolean!
        "resolved, unresolved, NOT_TWO_OPEN_PRIMARIES or FUTURE_DATED."
        status: String!
    }

    type PrimaryResolutionAssumptions {
        b2bChannelName: String!
        b2cChannelName: String!
        "The turnover window: first day inclusive, end day exclusive."
        turnoverFrom: String!
        turnoverTo: String!
    }

    type PrimaryResolutionResult {
        assumptions: PrimaryResolutionAssumptions!
        dryRun: Boolean!
        runDate: String!
        runId: String
        "The digest of the whole report; a real run needs the token of the dry run it confirms."
        confirmationToken: String!
        before: PrimaryResolutionCounts!
        after: PrimaryResolutionCounts!
        totalsByRule: [PrimaryResolutionRuleTotal!]!
        resolved: Int!
        unresolved: Int!
        refused: Int!
        degraded: Int!
        applied: Int!
        changedSinceReport: Int!
        indexCreated: Boolean!
        rowsTotal: Int!
        "One page of the report rows, ordered by partner."
        rows: [PrimaryResolutionRow!]!
    }

    input PrimaryResolutionInput {
        dryRun: Boolean!
        confirmationToken: String
        allowDegraded: Boolean
        "Sales channel names of the two segments; default B2B and B2C."
        b2bChannelName: String
        b2cChannelName: String
        "Report page, at most 500 rows; the totals are always complete."
        take: Int
        skip: Int
        "Only the rows decided by this rule."
        rule: Int
    }

    extend type Mutation {
        "One-off data step of #555 (superadmin only): keeps one open primary territory per partner holding two, then creates the unique index."
        resolveDualSegmentPrimaryTerritories(
            input: PrimaryResolutionInput!
        ): PrimaryResolutionResult!
    }
`;
