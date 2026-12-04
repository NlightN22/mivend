import gql from 'graphql-tag';

export const adminOrderLineEditSchema = gql`
    type OrderLineWarehouseStock {
        warehouseErpId: String!
        name: String
        free: Int!
    }

    type OrderLineOrganizationStock {
        id: String!
        name: String
        stock: Float!
        hasContract: Boolean!
        selling: Boolean!
    }

    type OrderLineAvailability {
        orderLineId: ID!
        needed: Int!
        "What the warehouse and the line's own organization can cover now."
        available: Int!
        "available capped at the ordered quantity."
        fitting: Int!
        "warehouse | organization, null when the line is fully covered."
        limitedBy: String
        "The order.warehouse-stock condition computed now."
        warehouseShort: Boolean!
        "The pack multiple the quantity must respect."
        step: Int!
        warehouses: [OrderLineWarehouseStock!]!
        organizations: [OrderLineOrganizationStock!]!
    }

    type OrderLineSplitOutcome {
        orderLineId: ID!
        requested: Int!
        kept: Int!
        shortfall: Int!
    }

    type OrderLineShortfall {
        id: ID!
        orderLineId: ID!
        productVariantId: ID!
        sku: String
        name: String
        requestedQuantity: Int!
        keptQuantity: Int!
        shortfallQuantity: Int!
        "warehouse | organization: the source that limited the line when it was cut."
        limitedBy: String
        createdAt: DateTime!
    }

    type OrderLineQuote {
        variantId: ID!
        sku: String!
        name: String!
        "The order's customer price for one unit, in the order's price terms."
        customerPrice: Int!
        "What the line discount is measured from; the customer price itself (a placed line list price already carries it)."
        referencePrice: Int!
        "The variant's sales unit from the ERP unit data; null when it has none."
        unitName: String
        "The quantity must be a multiple of this (pack rule or enforced multiplicity); 1 when free."
        multiple: Int!
        "What the branch warehouses can cover now (the line's own organization cap applies once it is added)."
        available: Int!
    }

    extend type Query {
        "Price (for the given quantity, default 1) and stock of an article for this order's customer, refused like addOrderLineBySku. Needs ConfirmOrder and order visibility."
        orderLineQuote(orderId: ID!, sku: String!, quantity: Int): OrderLineQuote!
        "Demand cut from the order by 'cut to available stock' (#233). Needs ReadOrder and order visibility."
        orderLineShortfalls(orderId: ID!): [OrderLineShortfall!]!
        "Stock that applies to each line, per warehouse and per organization (#233). Needs ReadOrder."
        orderLineAvailability(orderId: ID!): [OrderLineAvailability!]!
    }

    extend type Mutation {
        "Staff edits before confirmation (#233); need ConfirmOrder, refused after a reservation, ERP registration or payment."
        changeOrderLineQuantity(orderId: ID!, orderLineId: ID!, quantity: Int!): Boolean!
        removeOrderLine(orderId: ID!, orderLineId: ID!): Boolean!
        "Adds a position by its exact article (SKU); an existing line of the same product grows."
        addOrderLineBySku(orderId: ID!, sku: String!, quantity: Int!): Boolean!
        "Cuts the short lines to what stock covers and records the rest as shortfall."
        splitOrderLinesByStock(orderId: ID!): [OrderLineSplitOutcome!]!
    }
`;
