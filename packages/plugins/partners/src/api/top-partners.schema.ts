import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const topPartnersApiExtensions: DocumentNode = gql`
    input TopPartnersInput {
        "Whole calendar months as UTC month starts: from is the first day of the first month, to the first day after the last."
        from: DateTime!
        to: DateTime!
        timeZone: String
    }

    type TopPartnersRow {
        "1 is the largest."
        rank: Int!
        partnerId: ID!
        partnerNumber: String!
        partnerName: String!
        "Net sales of the whole window, by the partner the counterparty is linked to today."
        amount: String!
        "One amount per month of the window, 0.00 for a month without sales."
        monthly: [String!]!
    }

    type TopPartnersCurrency {
        currency: String!
        rows: [TopPartnersRow!]!
        "Net sales of every partner with positive net sales in this currency."
        totalAmount: String!
        rankedCount: Int!
    }

    type TopPartners {
        state: OrderAnalyticsState!
        "First day of each month of the window."
        months: [String!]!
        currencies: [TopPartnersCurrency!]!
        unresolvedCurrencies: [String!]!
        "Some counterparties of a partner are outside the caller's visibility and are not counted."
        partiallyVisible: Boolean!
    }

    extend type Query {
        "The caller's partners ranked by net sales over the window (ReadAnalytics and ReadPartners), one ranking per currency, attributed by the current partner of each counterparty."
        ownTopPartners(input: TopPartnersInput!): TopPartners!
    }
`;
