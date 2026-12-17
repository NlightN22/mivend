import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerNotReadyWorklistApiExtensions: DocumentNode = gql`
    "An active counterparty an order cannot be started for (readiness errors). Fixed in the ERP, never here."
    type NotReadyCounterparty {
        counterpartyId: ID!
        erpId: String!
        name: String!
        taxId: String!
        "Current partner; null when the counterparty has none."
        partnerId: ID
        partnerNumber: String!
        partnerName: String!
        "Readiness error codes: no-usable-contract, counterparty-without-erp-id."
        reasons: [String!]!
        "Latest order of the last 12 months; null when there is none."
        lastOrderAt: DateTime
        ordersLast12Months: Int!
    }

    type NotReadyCounterpartyList {
        items: [NotReadyCounterparty!]!
        totalItems: Int!
    }

    extend type Query {
        "Active counterparties inside the caller's counterparty scope that fail the order readiness check, those with orders in the last 12 months first then by latest order, at most 50 per page. reason is a readiness code; hadOrders narrows to counterparties with (true) or without (false) orders in the last 12 months."
        counterpartiesNotReadyForOrder(
            filter: CounterpartyFilterParameter
            reason: String
            hadOrders: Boolean
            take: Int
            skip: Int
        ): NotReadyCounterpartyList!
    }
`;
