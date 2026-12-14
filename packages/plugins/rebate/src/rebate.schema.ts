import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateSchema: DocumentNode = gql`
    type RebateScaleStep {
        threshold: Float!
        ratePercent: Float!
    }

    type RebateAgreement {
        uuid: String!
        number: String!
        version: Int!
        partnerUuid: String!
        status: String!
        templateUuid: String!
        templateVersion: Int!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        scale: [RebateScaleStep!]!
        limitAmount: Float
        goalCommitmentUuid: String
        goalAmount: Float
        publishedToClient: Boolean!
        partnerId: ID
        partnerName: String
    }

    type RebateSettlement {
        uuid: String!
        number: String!
        agreementUuid: String!
        periodFrom: String!
        periodTo: String!
        factBase: Float!
        ratePercent: Float!
        settledBefore: Float!
        amount: Float!
        status: String!
        erpTransferStatus: String!
    }

    type RebateTemplate {
        uuid: String!
        key: String!
        version: Int!
        nameKey: String
        name: String
        current: Boolean!
        metrics: [String!]!
        intervals: [String!]!
        kind: String!
        goalKinds: [String!]!
        budgetPolicies: [String!]!
        joiningModes: [String!]!
        usable: Boolean!
        fieldRules: [MechanismTemplateFieldRule!]!
    }

    type RebateProgress {
        ratePercent: Float!
        currentStep: Int
        nextStep: Int
        nextThreshold: Float
        nextRatePercent: Float
        missingToNext: Float
        goalPercent: Int
        factBase: Float!
        dataDate: DateTime!
    }

    input RebateScaleStepInput {
        threshold: Float!
        ratePercent: Float!
    }

    input SaveRebateAgreementDraftInput {
        uuid: String
        expectedVersion: Int
        partnerUuid: String!
        templateUuid: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        scale: [RebateScaleStepInput!]!
        limitAmount: Float
        goalCommitmentUuid: String
        goalAmount: Float
    }

    extend type Query {
        rebateAgreement(uuid: String!): RebateAgreement
        rebateAgreementsOfPartner(partnerUuid: String!, take: Int): [RebateAgreement!]!
        rebateTemplates: [RebateTemplate!]!
        rebateProgress(agreementUuid: String!): RebateProgress
        rebateSettlements(agreementUuid: String!, take: Int): [RebateSettlement!]!
    }

    extend type Mutation {
        saveRebateAgreementDraft(input: SaveRebateAgreementDraftInput!): RebateAgreement!
        submitRebateAgreement(uuid: String!): RebateAgreement!
        suspendRebateAgreement(uuid: String!): RebateAgreement!
        resumeRebateAgreement(uuid: String!): RebateAgreement!
        endRebateAgreement(uuid: String!): RebateAgreement!
        publishRebateAgreement(uuid: String!, published: Boolean!): RebateAgreement!
    }
`;
