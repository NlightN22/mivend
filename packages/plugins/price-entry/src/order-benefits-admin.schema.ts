import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const orderBenefitsAdminSchema: DocumentNode = gql`
    "A discount in force on some lines of the order; markups and list prices are never listed."
    type AppliedBenefit {
        "list | personal | marketing | volume | promo"
        sourceKind: String!
        sourceNumber: String
        sourceTitle: String
        percent: Float!
        lineCount: Int!
    }

    "The smallest quantity to add to one draft line that the pricing confirms to lower its price."
    type NextBenefit {
        orderLineId: ID!
        "base units"
        addQuantity: Int!
        percent: Float!
    }

    "Only the secured quantity (in stock or reserved) counts towards thresholds"
    type SecuredLine {
        orderLineId: ID!
        orderedQuantity: Int!
        securedQuantity: Int!
    }

    "A draft order is priced now; a placed order lists its stored decisions and has no next steps."
    type OrderBenefits {
        applied: [AppliedBenefit!]!
        next: [NextBenefit!]!
        lines: [SecuredLine!]!
    }

    extend type Query {
        orderBenefits(orderId: ID!): OrderBenefits!
    }
`;
