import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateShopSchema: DocumentNode = gql`
    type ClientRebateAgreement {
        uuid: String!
        number: String!
        status: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        scale: [RebateScaleStep!]!
        limitAmount: Float
        goalAmount: Float
    }

    type ClientRebateProgress {
        ratePercent: Float!
        currentStep: Int
        nextStep: Int
        nextThreshold: Float
        nextRatePercent: Float
        factAmount: Float!
        missingToNext: Float
        goalPercent: Int
        amountIfEndedNow: Float!
        amountAtGoal: Float
        dataDate: DateTime!
    }

    type ClientRebateSettlement {
        uuid: String!
        number: String!
        periodFrom: String!
        periodTo: String!
        amount: Float!
        status: String!
    }

    type RebateScaleStep {
        threshold: Float!
        ratePercent: Float!
    }

    extend type Query {
        rebateAgreementsForMe: [ClientRebateAgreement!]!
        rebateProgressForMe(agreementUuid: String!): ClientRebateProgress
        rebateSettlementsForMe(agreementUuid: String!, take: Int): [ClientRebateSettlement!]!
    }
`;
