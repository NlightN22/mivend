import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateRegisterSchema: DocumentNode = gql`
    "One agreement of the registry; a figure without a data source is empty (unknown, not zero)."
    type RebateAgreementRow {
        uuid: String!
        number: String!
        partnerUuid: String!
        partnerId: ID
        partnerName: String
        "The primary territories of the partner today, as on the partner card."
        territoryNames: String
        "Brands the goods scope names; empty when it names none."
        brandNames: String
        "True when the agreement has no product restriction: every brand."
        wholeAssortment: Boolean!
        status: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        currentRatePercent: Float
        currentStep: Int
        "amount (money in minor units of goalCurrency) or volume (quantity); empty when there is no goal figure."
        goalKind: String
        goalValue: Float
        goalCurrency: String
        "Fulfilment of the goal, capped at 100."
        goalPercent: Int
        factBase: Float
        "Accrued on the turnover to date by the current version, before settlements."
        expectedBonus: Float
        responsibleId: ID
        responsibleName: String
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
        "'agreement' or 'program' (a mass program)."
        sourceKind: String!
        "Uuid and number of the agreement or of the program."
        sourceUuid: String!
        sourceNumber: String!
        partnerUuid: String!
        partnerId: ID
        partnerName: String
        periodFrom: String!
        periodTo: String!
        currency: String!
        "Turnover from the start of the agreement or program period to the period end."
        factBase: Float!
        amount: Float!
        "'regular' pays, 'recovery' withholds a paid rebate on returns and is negative."
        kind: String!
        status: String!
        erpTransferStatus: String!
    }

    type RebateSettlementRowList {
        items: [RebateSettlementRow!]!
        totalItems: Int!
        totalItemsCapped: Boolean!
    }

    "A recorded skip: a stable code for known reasons (null for an unknown one) and the server text in English."
    type RebateOutboxSkip {
        code: String
        text: String!
    }

    "One settlement with what the stored row holds; the breakdown is read by rebateSettlementLines."
    type RebateSettlementCard {
        "Why the confirmed, not yet sent settlement was not handed to the ERP (the latest recorded skip); null when none. Resolved by the ERP integration."
        outboxSkip: RebateOutboxSkip
        uuid: String!
        number: String!
        sourceKind: String!
        sourceUuid: String!
        sourceNumber: String!
        sourceVersion: Int!
        partnerUuid: String!
        partnerId: ID
        partnerName: String
        periodFrom: String!
        periodTo: String!
        currency: String!
        "Net shipped kilograms of a volume settlement."
        volumeKg: Float
        "Volume only: money of goods without a weight, left out of the kilograms and the payout (minor units)."
        unweighedAmount: Float
        factBase: Float!
        ratePercent: Float!
        settledBefore: Float!
        amount: Float!
        status: String!
        erpTransferStatus: String!
        erpId: String
        erpTransferNote: String
        correctsSettlementUuid: String
        kind: String!
        "The settlement a recovery withholds from; null for a regular one."
        linkedSettlementUuid: String
        linkedSettlementNumber: String
        recalculationVersion: Int!
        "Number of lines of the breakdown; read them with rebateSettlementLines."
        lineCount: Int!
    }

    input RebateAgreementFilterParameter {
        number: StringOperators
        partnerName: StringOperators
        partnerId: StringOperators
        responsibleId: StringOperators
        "Territory ids; matches the primary territory the partner is in today."
        territory: StringOperators
        "Brand (manufacturer) ids; matches a goods scope that names the brand or covers the whole assortment."
        brand: StringOperators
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
        "mine (responsible is the caller), team (with every subordinate) or all; it only narrows."
        ownership: String
        take: Int
        skip: Int
        filter: RebateAgreementFilterParameter
        sort: RebateAgreementSortParameter
    }

    input RebateSettlementFilterParameter {
        number: StringOperators
        sourceNumber: StringOperators
        partnerName: StringOperators
        partnerId: StringOperators
        status: StringOperators
        kind: StringOperators
        erpTransferStatus: StringOperators
        periodFrom: DateOperators
        periodTo: DateOperators
        factBase: NumberOperators
        amount: NumberOperators
        _and: [RebateSettlementFilterParameter!]
    }

    input RebateSettlementSortParameter {
        number: SortOrder
        periodTo: SortOrder
        factBase: SortOrder
        amount: SortOrder
        status: SortOrder
    }

    input RebateSettlementListOptions {
        "mine (responsible is the caller), team (with every subordinate) or all; it only narrows."
        ownership: String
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
