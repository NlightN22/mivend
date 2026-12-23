import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateSchema: DocumentNode = gql`
    type RebateAssortmentItem {
        "'product', 'brand' or 'category'."
        kind: String!
        erpId: String!
        name: String!
    }

    type RebateAssortment {
        target: Int!
        items: [RebateAssortmentItem!]!
    }

    type RebateAssortmentProgress {
        bought: Int!
        target: Int!
        total: Int!
        met: Boolean!
        missing: [RebateAssortmentItem!]!
    }

    "A new item is named by its entity id; one already on the document by its ERP id."
    input RebateAssortmentItemInput {
        kind: String!
        entityId: ID
        erpId: String
    }

    input RebateAssortmentInput {
        target: Int!
        items: [RebateAssortmentItemInput!]!
    }

    "How the growth rebate is agreed: where the comparison base comes from and the floor under it."
    type RebateGrowth {
        "'year-before' (the same interval a year earlier) or 'previous' (the stretch of the same length right before)."
        basePeriod: String!
        minimumBase: Float
    }

    input RebateGrowthInput {
        basePeriod: String!
        minimumBase: Float
    }

    "The base of one interval as fixed after it ended, with where it came from."
    type RebateGrowthBase {
        base: Float!
        minimumBase: Float
        effective: Float!
        baseFrom: String!
        baseTo: String!
        basePeriod: String!
        dataDate: String!
        source: String!
    }

    "state: 'unknown' (not fixed yet, no figure), 'no-base' (nothing to grow from, no reward) or 'fixed'."
    type RebateGrowthProgress {
        state: String!
        base: RebateGrowthBase
        growthPercent: Float
    }

    "The partner commitment terms copied into the version; a fulfilment rebate is judged by them."
    type RebateCommitmentTerms {
        number: String!
        "'amount' (target in minor units) or 'weight' (target in kilograms)."
        kind: String!
        target: Float!
        "'contract' (all goods), 'brand' or 'category'."
        scope: String!
    }

    "Purchases under the commitment against its target; nothing is paid below 100 percent."
    type RebateFulfilmentProgress {
        kind: String!
        target: Float!
        achieved: Float!
        percent: Int!
        met: Boolean!
    }

    type RebateScaleStep {
        threshold: Float!
        ratePercent: Float!
    }

    type RebateAgreement {
        uuid: String!
        "The running agreement these terms replace from their start."
        supersedesUuid: String
        "Another recipient is on approval."
        recipientChangePending: Boolean!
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
        "whole-turnover or progressive (each step's rate pays its own part)."
        scaleMethod: String!
        metric: String!
        assortment: RebateAssortment
        growth: RebateGrowth
        scale: [RebateScaleStep!]!
        limitAmount: Float
        "The partner commitment the goal follows; its target is copied into goalSnapshotAmount. Never together with goalAmount."
        goalPartnerCommitmentUuid: String
        goalPartnerCommitmentNumber: String
        goalSnapshotAmount: Float
        commitmentTerms: RebateCommitmentTerms
        goalAmount: Float
        belowFloorAllowed: Boolean!
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        publishedToClient: Boolean!
        partnerId: ID
        partnerName: String
    }

    type RebateSettlement {
        volumeKg: Float
        "Volume only: money of goods without a weight, left out of the kilograms and the payout (minor units)."
        unweighedAmount: Float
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
        baseFigure: RebateGrowthBase
    }

    type RebateTemplate {
        uuid: String!
        key: String!
        version: Int!
        nameKey: String
        name: String
        current: Boolean!
        "whole-turnover or progressive (each step's rate pays its own part)."
        scaleMethod: String!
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
        "Net shipped kilograms; only for the metric volume, whose thresholds are kilograms."
        volumeKg: Float
        "Volume only: money of goods without a weight, left out of the kilograms and the payout (minor units)."
        unweighedAmount: Float
        goalPercent: Int
        factBase: Float!
        dataDate: DateTime!
        assortment: RebateAssortmentProgress
        growth: RebateGrowthProgress
        commitment: RebateFulfilmentProgress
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
        assortment: RebateAssortmentInput
        growth: RebateGrowthInput
        scale: [RebateScaleStepInput!]!
        limitAmount: Float
        goalPartnerCommitmentUuid: String
        goalAmount: Float
        belowFloorAllowed: Boolean
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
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
        "A successor draft of a running agreement, starting at least 10 working days ahead."
        newRebateAgreementVersion(uuid: String!, effectiveFrom: String!): RebateAgreement!
        suspendRebateAgreement(uuid: String!): RebateAgreement!
        resumeRebateAgreement(uuid: String!): RebateAgreement!
        endRebateAgreement(uuid: String!): RebateAgreement!
        publishRebateAgreement(uuid: String!, published: Boolean!): RebateAgreement!
    }
`;
