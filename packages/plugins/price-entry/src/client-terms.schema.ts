import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const clientTermsSchema: DocumentNode = gql`
    input CommercialTermsOptions {
        take: Int
        skip: Int
        "special-terms | marketing | all (the default)"
        kind: String
    }

    "Special terms and marketing activities a manager has shown to the signed-in customer's own counterparty."
    type CustomerTerm {
        uuid: String!
        "special-terms | marketing"
        kind: String!
        number: String!
        title: String
        "active | upcoming | ended"
        status: String!
        "Null for a fixed price."
        percent: Int
        "additional-discount | final-discount | fixed-price"
        benefitType: String!
        "Minor units per unit, for a fixed price."
        fixedPrice: Int
        currencyCode: String
        productGroupName: String
        validFrom: DateTime!
        validTo: DateTime!
    }

    type CustomerTermList {
        items: [CustomerTerm!]!
        totalItems: Int!
    }

    "The winner of the price of one order line or of the price the caller sees for a variant; the number and title only of special terms shown to the customer."
    type PriceExplanation {
        "list | personal | marketing | volume | promo"
        sourceKind: String!
        sourceNumber: String
        sourceTitle: String
        percent: Float
        "The kind of benefit of the shown special terms; null when they are not named."
        benefitType: String
        referencePrice: Int!
        price: Int!
    }

    extend type Query {
        myCommercialTerms(options: CommercialTermsOptions): CustomerTermList!
        priceExplanation(orderLineId: ID!): PriceExplanation
        priceExplanationForVariant(variantId: ID!): PriceExplanation
    }
`;
