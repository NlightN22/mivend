import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const clientTermsSchema: DocumentNode = gql`
    input CommercialTermsOptions {
        take: Int
        skip: Int
        "special-terms | marketing | all (the default)"
        kind: String
    }

    type CustomerLadderStep {
        "Kilograms for weight, minor currency units for amount."
        threshold: Float!
        percent: Int!
    }

    type CustomerLadder {
        "weight | amount"
        metric: String!
        steps: [CustomerLadderStep!]!
    }

    "Special terms and marketing activities a manager has shown to the signed-in customer's own counterparty."
    type CustomerTerm {
        uuid: String!
        "special-terms | marketing"
        kind: String!
        number: String!
        title: String
        "active | upcoming | ended | stopped"
        status: String!
        "When the term was ended early; it no longer applies from this moment."
        stoppedAt: DateTime
        "Null for a fixed price."
        percent: Int
        "additional-discount | final-discount | fixed-price"
        benefitType: String!
        "Minor units per unit, for a fixed price."
        fixedPrice: Int
        currencyCode: String
        productGroupName: String
        "The threshold steps within one order; percent is then the top step."
        ladder: CustomerLadder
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

    "A discount now in force on some lines; markups and list prices are never listed."
    type AppliedBenefit {
        "list | personal | marketing | volume | promo"
        sourceKind: String!
        sourceNumber: String
        sourceTitle: String
        percent: Float!
        lineCount: Int!
    }

    "The smallest quantity to add to one cart line that the pricing confirms to lower its price."
    type NextBenefit {
        orderLineId: ID!
        "base units"
        addQuantity: Int!
        percent: Float!
    }

    type CartBenefits {
        applied: [AppliedBenefit!]!
        next: [NextBenefit!]!
    }

    extend type Query {
        cartBenefits: CartBenefits!
        orderBenefits(orderId: ID!): [AppliedBenefit!]!
        myCommercialTerms(options: CommercialTermsOptions): CustomerTermList!
        priceExplanation(orderLineId: ID!): PriceExplanation
        priceExplanationForVariant(variantId: ID!): PriceExplanation
    }
`;
