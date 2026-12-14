import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateRegisterSchema: DocumentNode = gql`
    "One agreement of the registry; rate, step and goal are empty until the first accrual (unknown, not zero)."
    type RebateAgreementRow {
        uuid: String!
        number: String!
        partnerUuid: String!
        partnerId: ID
        partnerName: String
        status: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        currentRatePercent: Float
        currentStep: Int
        goalPercent: Int
        factBase: Float
        lastSettlementNumber: String
        lastSettlementPeriodFrom: String
        lastSettlementPeriodTo: String
        lastSettlementAmount: Float
    }

    type RebateAgreementRowList {
        items: [RebateAgreementRow!]!
        totalItems: Int!
        "True when more rows matched than the count ceiling: totalItems is then 'at least'."
        totalItemsCapped: Boolean!
    }

    type RebateSettlementRow {
        uuid: String!
        number: String!
        agreementUuid: String!
        agreementNumber: String!
        partnerUuid: String!
        partnerId: ID
        partnerName: String
        periodFrom: String!
        periodTo: String!
        currency: String!
        amount: Float!
        status: String!
        erpTransferStatus: String!
    }

    type RebateSettlementRowList {
        items: [RebateSettlementRow!]!
        totalItems: Int!
        totalItemsCapped: Boolean!
    }

    "One settlement with what the stored row holds; there is no per-sale breakdown."
    type RebateSettlementCard {
        uuid: String!
        number: String!
        agreementUuid: String!
        agreementNumber: String!
        agreementVersion: Int!
        partnerUuid: String!
        partnerId: ID
        partnerName: String
        periodFrom: String!
        periodTo: String!
        currency: String!
        factBase: Float!
        ratePercent: Float!
        settledBefore: Float!
        amount: Float!
        status: String!
        erpTransferStatus: String!
        erpId: String
        erpTransferNote: String
        correctsSettlementUuid: String
    }

    input RebateAgreementFilterParameter {
        number: StringOperators
        partnerName: StringOperators
        partnerId: StringOperators
        status: StringOperators
        currency: StringOperators
        settlementInterval: StringOperators
        periodFrom: DateOperators
        periodTo: DateOperators
        _and: [RebateAgreementFilterParameter!]
    }

    input RebateAgreementSortParameter {
        number: SortOrder
        partnerName: SortOrder
        status: SortOrder
        periodFrom: SortOrder
        periodTo: SortOrder
    }

    input RebateAgreementListOptions {
        take: Int
        skip: Int
        filter: RebateAgreementFilterParameter
        sort: RebateAgreementSortParameter
    }

    input RebateSettlementFilterParameter {
        number: StringOperators
        agreementNumber: StringOperators
        partnerName: StringOperators
        partnerId: StringOperators
        status: StringOperators
        erpTransferStatus: StringOperators
        periodFrom: DateOperators
        periodTo: DateOperators
        amount: NumberOperators
        _and: [RebateSettlementFilterParameter!]
    }

    input RebateSettlementSortParameter {
        number: SortOrder
        periodTo: SortOrder
        amount: SortOrder
        status: SortOrder
    }

    input RebateSettlementListOptions {
        take: Int
        skip: Int
        filter: RebateSettlementFilterParameter
        sort: RebateSettlementSortParameter
    }

    extend type Query {
        rebateAgreements(options: RebateAgreementListOptions): RebateAgreementRowList!
        rebateSettlementsRegister(options: RebateSettlementListOptions): RebateSettlementRowList!
        rebateSettlement(uuid: String!): RebateSettlementCard
    }
`;
