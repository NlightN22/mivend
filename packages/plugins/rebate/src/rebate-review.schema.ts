import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateReviewSchema: DocumentNode = gql`
    "A manual correction of one calculation."
    type RebateSettlementAdjustment {
        uuid: String!
        amount: Float!
        reason: String!
        createdAt: DateTime!
    }

    extend type RebateSettlementCard {
        "Amount of the calculation itself; amount is this plus the adjustments."
        calculatedAmount: Float!
        adjustmentAmount: Float!
        "Echoed back by every review action; a changed calculation is refused as stale."
        revision: Int!
        reviewNote: String
        reviewedAt: DateTime
        "False when a later period is already calculated."
        canRecalculate: Boolean!
        adjustments: [RebateSettlementAdjustment!]!
        "The fixed base of a growth settlement; null for another metric."
        baseFigure: RebateGrowthBase
    }

    extend type Mutation {
        "Sends the calculation to the approvals service; its approval confirms it."
        submitRebateSettlement(uuid: String!, revision: Int!): RebateSettlementCard
        "Signed amount in minor units."
        adjustRebateSettlement(
            uuid: String!
            revision: Int!
            amount: Float!
            reason: String!
        ): RebateSettlementCard
        "rereadBase asks a growth settlement to read its base again; without it the fixed base is kept."
        recalculateRebateSettlement(
            uuid: String!
            revision: Int!
            rereadBase: Boolean
        ): RebateSettlementCard
        "Sends a settlement the ERP refused again, with the same data and version."
        resendRebateSettlement(uuid: String!): RebateSettlementCard
    }
`;
