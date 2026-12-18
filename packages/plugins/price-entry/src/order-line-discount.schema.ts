import gql from 'graphql-tag';

export const orderLineDiscountSchema = gql`
    """
    The discount of one order line in percent of its price before commercial rules (referencePrice).
    """
    type OrderLineDiscount {
        orderLineId: ID!
        discountPercent: Float
        "Minor units per unit, in the order line's listPrice tax terms."
        referencePrice: Int!
        unitPrice: Int!
    }

    extend type Query {
        orderLineDiscounts(orderId: ID!): [OrderLineDiscount!]!
    }

    extend type Mutation {
        """
        Raise the manual unit price of a placed order line toward its price without a discount. Never deepens a discount.
        """
        reduceOrderLineDiscount(
            orderId: ID!
            orderLineId: ID!
            targetUnitPrice: Int!
            justification: String
        ): Boolean!
        "Drop the manual price and return the line to automatic discounting. Always allowed."
        revertOrderLineDiscount(orderId: ID!, orderLineId: ID!): Boolean!
    }
`;
