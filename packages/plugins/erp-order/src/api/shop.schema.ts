import { gql } from 'graphql-tag';

// Uses Vendure's own OrderListOptions/OrderList; `search` is a bare arg because it is not a real Order column (backend-plugin-rules skill).
export const shopApiExtensions = gql`
    extend type Query {
        myOrders(options: OrderListOptions, search: String): OrderList!
        orderStatuses: [OrderStatusInfo!]!
        myReturns(options: ClientReturnListOptions): ClientReturnList!
    }

    input ClientReturnListOptions {
        take: Int
        skip: Int
    }

    "A posted customer return from the ERP sales-document stream."
    type ClientReturn {
        id: ID!
        number: String!
        issueDate: DateTime
        amount: Int
        currencyCode: String
        orderCode: String
    }

    type ClientReturnList {
        items: [ClientReturn!]!
        totalItems: Int!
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

    type OrderStatusInfo {
        code: String!
        name: String!
        description: String!
        customerGroup: String!
        terminal: Boolean!
        cancelled: Boolean!
        rejected: Boolean!
        customerVisible: Boolean!
    }

    extend type Order {
        statusHistory: [OrderStatusHistoryEntry!]!
    }
`;
