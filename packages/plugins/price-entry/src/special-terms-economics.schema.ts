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

    extend type Query {
        specialTermsEconomics(input: SpecialTermsEconomicsInput!): SpecialTermsEconomics!
    }
`;
