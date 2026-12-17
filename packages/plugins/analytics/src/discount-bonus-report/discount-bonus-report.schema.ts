import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const discountBonusReportSchema: DocumentNode = gql`
    enum DiscountBonusDimension {
        BRAND
        COUNTERPARTY
        PARTNER
    }

    enum DiscountsState {
        OK
        NOT_CONFIGURED
        UNAVAILABLE
    }

    input DiscountBonusPartnerFilterInput {
        "Partner ids as picked in the partner lookup."
        ids: [ID!]!
        exclude: Boolean
    }

    input DiscountBonusInput {
        from: DateTime!
        to: DateTime!
        dimension: DiscountBonusDimension!
        timeZone: String
        "Customer and brand names typed in the filter builder; the server resolves them inside the viewer's scope."
        entityFilters: [OrderAnalyticsEntityFilterInput!]
        "Customer groups and brand groups; the whole subtree is meant."
        groupFilters: [OrderAnalyticsGroupFilterInput!]
        partnerFilters: [DiscountBonusPartnerFilterInput!]
    }

    type DiscountBonusFigures {
        revenueNet: String!
        retroBonus: String!
        "Null until the discounts method is wired."
        discount: String
        "Percent of the list revenue (net revenue plus discount)."
        discountShare: String
        "Percent of the net revenue."
        retroBonusShare: String
    }

    type DiscountBonusRow {
        "Empty when the value is not specified."
        dimensionId: String!
        label: String!
        "PARTNER breakdown: the row of counterparties without a partner the viewer may see."
        withoutPartner: Boolean!
        revenueNet: String!
        retroBonus: String!
        discount: String
        discountShare: String
        retroBonusShare: String
    }

    type DiscountBonusReport {
        state: OrderAnalyticsState!
        discountsState: DiscountsState!
        rows: [DiscountBonusRow!]!
        total: DiscountBonusFigures
        limitedToVisibleCustomers: Boolean!
        otherCurrencyRows: Int!
        discountLinesUnknown: Int!
        timedOut: Boolean!
    }

    extend type Query {
        discountBonusReport(input: DiscountBonusInput!): DiscountBonusReport!
    }
`;
