import gql from 'graphql-tag';

export const adminApiSchema = gql`
    extend type Query {
        visibleOrders(
            options: OrderListOptions
            managerId: ID
            customerId: ID
            search: String
            "Replaces options: shared list engine, same visibility, no Vendure filter/sort."
            list: OrderListInput
        ): OrderList!
        "One COUNT per filter over a single scan of the caller's visible orders; same scope, customer, manager and search as visibleOrders."
        visibleOrdersCounts(
            filters: [OrderCountFilterInput!]!
            managerId: ID
            customerId: ID
            search: String
        ): [OrderCount!]!
        "Sum of totalWithTax over the caller's visible orders matching options.filter"
        visibleOrdersAmount(options: OrderListOptions): Money!
        "Latest placed-order date per listed counterparty, visible orders only"
        lastOrderDates(counterpartyIds: [ID!]!): [CounterpartyLastOrder!]!
        orderStatuses: [OrderStatusInfo!]!
    }

    extend type Order {
        "The order's own counterparty, else its customer's"
        counterparty: Counterparty
    }

    "At most 20 per request; the key is echoed back in OrderCount."
    input OrderCountFilterInput {
        key: String!
        filter: OrderListFilter
    }

    type OrderCount {
        key: String!
        count: Int!
    }

    type CounterpartyLastOrder {
        counterpartyId: ID!
        lastOrderAt: DateTime!
    }

    type OrderStatusInfo {
        code: String!
        name: String!
        description: String!
        rank: Int!
        customerGroup: String!
        customerVisible: Boolean!
        terminal: Boolean!
        warehouseStarted: Boolean!
        shipped: Boolean!
        delivered: Boolean!
        cancelled: Boolean!
        rejected: Boolean!
        externalNoReserve: Boolean!
    }

    type OrderStatusHistoryEntry {
        uuid: String!
        previousStatus: String
        status: String!
        occurredAt: DateTime!
        reference: OrderStatusReferenceInfo
    }

    type OrderStatusReferenceInfo {
        code: String!
        name: String!
        description: String!
        customerVisible: Boolean!
    }

    extend type Order {
        statusHistory: [OrderStatusHistoryEntry!]!
    }

    extend type Mutation {
        "Staff pick one of the order client's trading points on a draft order; null means self-pickup."
        setDraftOrderTradingPoint(orderId: ID!, tradingPointId: ID): Boolean!
    }
`;
