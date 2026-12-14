import gql from 'graphql-tag';

export const specialTermsEconomicsSchema = gql`
    input SpecialTermsEconomicsInput {
        counterpartyIds: [ID!]!
        percent: Int!
        validFrom: DateTime!
        validTo: DateTime!
        facetCode: String
        facetValueCode: String
    }

    # Shipped sales without VAT for the previous period of the same length, one line per currency.
    type SpecialTermsEconomicsLine {
        currency: String!
        turnover: String!
        cost: String!
    }

    type SpecialTermsEconomics {
        "False means no trustworthy figure; it is never shown as zero."
        available: Boolean!
        periodFrom: DateTime!
        periodTo: DateTime!
        "The figures count all products, not only the chosen group."
        allProducts: Boolean!
        lines: [SpecialTermsEconomicsLine!]!
    }

    # Sales volume growth that keeps the gross profit of the previous period after the discount.
    type SpecialTermsPayback {
        "ok, not_payable (margin not above the discount) or unavailable (never shown as zero)."
        state: String!
        growthPercent: String
        periodFrom: DateTime!
        periodTo: DateTime!
        allProducts: Boolean!
        "Sale lines of the period, those with a known cost and those whose cost is an estimate."
        linesTotal: Int!
        linesWithCost: Int!
        linesEstimated: Int!
    }

    extend type Query {
        specialTermsPayback(input: SpecialTermsEconomicsInput!): SpecialTermsPayback!
        specialTermsEconomics(input: SpecialTermsEconomicsInput!): SpecialTermsEconomics!
    }
`;
