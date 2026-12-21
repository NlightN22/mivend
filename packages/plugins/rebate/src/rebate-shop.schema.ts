import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateShopSchema: DocumentNode = gql`
    type ClientRebateAssortmentItem {
        kind: String!
        name: String!
    }

    type ClientRebateAssortment {
        target: Int!
        items: [ClientRebateAssortmentItem!]!
    }

    type ClientRebateAssortmentProgress {
        bought: Int!
        target: Int!
        total: Int!
        met: Boolean!
        missing: [ClientRebateAssortmentItem!]!
    }

    "Where the comparison base comes from and the floor under it, as agreed."
    type ClientRebateGrowth {
        basePeriod: String!
        minimumBase: Float
    }

    "The fixed base of an ended interval; absent until it is fixed."
    type ClientRebateGrowthBase {
        base: Float!
        effective: Float!
        baseFrom: String!
        baseTo: String!
        basePeriod: String!
    }

    type ClientRebateGrowthProgress {
        state: String!
        base: ClientRebateGrowthBase
        growthPercent: Float
    }

    type ClientRebateAgreement {
        uuid: String!
        number: String!
        status: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        assortment: ClientRebateAssortment
        growth: ClientRebateGrowth
        scale: [RebateScaleStep!]!
        "whole-turnover or progressive (each step's rate pays its own part)."
        scaleMethod: String!
        limitAmount: Float
        goalAmount: Float
        commitmentTerms: ClientRebateCommitmentTerms
    }

    type ClientRebateCommitmentTerms {
        number: String!
        kind: String!
        target: Float!
    }

    type ClientRebateFulfilmentProgress {
        kind: String!
        target: Float!
        achieved: Float!
        percent: Int!
        met: Boolean!
    }

    type ClientRebateProgress {
        ratePercent: Float!
        currentStep: Int
        nextStep: Int
        nextThreshold: Float
        nextRatePercent: Float
        factAmount: Float!
        missingToNext: Float
        volumeKg: Float
        "Volume only: money of goods without a weight, left out of the kilograms and the payout (minor units)."
        unweighedAmount: Float
        goalPercent: Int
        amountIfEndedNow: Float!
        amountAtGoal: Float
        forecastTurnover: Float
        forecastBonusAmount: Float
        dataDate: DateTime!
        assortment: ClientRebateAssortmentProgress
        growth: ClientRebateGrowthProgress
        commitment: ClientRebateFulfilmentProgress
    }

    type ClientRebateSettlement {
        uuid: String!
        number: String!
        periodFrom: String!
        periodTo: String!
        amount: Float!
        status: String!
    }

    type ClientRebateProgram {
        uuid: String!
        number: String!
        status: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        goalAmount: Float
        "Cap of the bonus of the partner in this program; null when none."
        limitAmount: Float
        started: Boolean!
        deadline: String!
        assortment: ClientRebateAssortment
        growth: ClientRebateGrowth
        "The program pays only after the partner accepted its terms."
        requiresAcceptance: Boolean!
        "Rises whenever the approved terms change; the acceptance is of one version."
        termsVersion: Int!
        "Highest version the partner accepted; null if never."
        acceptedTermsVersion: Int
        "True when acceptance is required and the current terms version is not accepted."
        needsAcceptance: Boolean!
        progress: ClientRebateProgramProgress
        metric: String!
        scale: [RebateScaleStep!]!
        "Latest participation of the partner: joined, approval, declined or exited."
        participation: String!
        exitedOn: String
        "True when the partner may file a new application after leaving."
        canRejoin: Boolean!
        "Day from which the application can be filed, when not yet."
        rejoinFrom: String
        "A declined application can be filed again only after this moment."
        reapplyAfter: DateTime
        settlements: [ClientRebateSettlement!]!
    }

    "A published running programme the partner matches and takes no part in."
    type ClientRebateOpenProgram {
        uuid: String!
        number: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        goalAmount: Float
        limitAmount: Float
        scale: [RebateScaleStep!]!
        assortment: ClientRebateAssortment
        growth: ClientRebateGrowth
        "False when the programme needs a goal per participant, which only a manager sets."
        canApply: Boolean!
    }

    type ClientRebateProgramAcceptance {
        uuid: String!
        number: String!
        programUuid: String!
        termsVersion: Int!
        acceptedAt: DateTime!
        channel: String!
    }

    type ClientRebateProgramProgress {
        ratePercent: Float!
        currentStep: Int
        nextStep: Int
        factAmount: Float!
        nextRatePercent: Float
        missingToNext: Float
        volumeKg: Float
        "Volume only: money of goods without a weight, left out of the kilograms and the payout (minor units)."
        unweighedAmount: Float
        goalPercent: Int
        dataDate: DateTime!
        assortment: ClientRebateAssortmentProgress
        growth: ClientRebateGrowthProgress
    }

    type RebateScaleStep {
        threshold: Float!
        ratePercent: Float!
    }

    extend type Query {
        rebateAgreementsForMe: [ClientRebateAgreement!]!
        rebateProgramsForMe: [ClientRebateProgram!]!
        rebateOpenProgramsForMe: [ClientRebateOpenProgram!]!
        rebateProgressForMe(agreementUuid: String!): ClientRebateProgress
        rebateSettlementsForMe(agreementUuid: String!, take: Int): [ClientRebateSettlement!]!
    }

    extend type Mutation {
        "Files the own partner's application to join or rejoin a programme; the approvals service decides it."
        applyForRebateProgram(programUuid: String!, comment: String): Boolean!
        "Accepts the given terms version for the own partner; a repeat returns the stored acceptance, an older version is refused (rebate.TERMS_VERSION_CHANGED)."
        acceptRebateProgramTerms(
            programUuid: String!
            termsVersion: Int!
        ): ClientRebateProgramAcceptance!
    }
`;
