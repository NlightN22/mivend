import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const grantedDiscountSchema: DocumentNode = gql`
    extend type Query {
        "Confirmed shipment-time discounts of the caller's own order, by shipment document; empty for any other order"
        grantedDiscountsForOrder(orderId: ID!): [GrantedDiscountShipment!]!
    }

    type GrantedDiscountShipment {
        documentNumber: String!
        documentDate: DateTime
        currencyCode: String
        items: [GrantedDiscountShipmentItem!]!
    }

    type GrantedDiscountShipmentItem {
        productId: ID
        productName: String
        sku: String
        "Minor currency units, summed per product in the shipment"
        amountMinor: Money!
    }
`;
