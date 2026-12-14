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
        percent: Int!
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
        referencePrice: Int!
        price: Int!
    }

    extend type Query {
        myCommercialTerms(options: CommercialTermsOptions): CustomerTermList!
        priceExplanation(orderLineId: ID!): PriceExplanation
        priceExplanationForVariant(variantId: ID!): PriceExplanation
    }
`;
