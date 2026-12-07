import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const fadingSchema: DocumentNode = gql`
    "The state of a customer by its own shipment rhythm, as the analytics service decides it."
    enum FadingState {
        ACTIVE
        FADING
        LOST
        NEW
    }

    "OK, or why no rows came: the analytics service is not configured, unavailable or the list is too large."
    enum FadingOutcome {
        OK
        NOT_CONFIGURED
        TOO_LARGE
        UNAVAILABLE
    }

    enum FadingCycleBasis {
        OWN
        HYBRID
        FALLBACK
    }

    type FadingCustomer {
        "Null when the customer is no longer known here."
        counterpartyId: ID
        counterpartyName: String!
        territoryNames: [String!]!
        responsibleNames: [String!]!
        lastShipmentDate: DateTime
        daysSinceLast: Int!
        "Null with fewer than two shipment days."
        medianGapDays: Float
        "The cycle the state is judged by: own median gap, blended with the group cycle, or the group cycle alone."
        cycleDays: Float
        cycleBasis: FadingCycleBasis
        shipmentDays: Int!
        "Net of returns, without VAT, over the window of the list."
        amount: Money!
        state: FadingState!
    }

    type FadingStateCount {
        state: FadingState!
        customers: Int!
    }

    type FadingCustomerList {
        outcome: FadingOutcome!
        items: [FadingCustomer!]!
        "Customers in the chosen states."
        totalItems: Int!
        "Over the whole filtered set, whatever states are chosen."
        stateCounts: [FadingStateCount!]!
        "Customers of the caller's scope after the filters, with or without shipments."
        scopeCustomers: Int!
    }

    input FadingCustomerFilterParameter {
        shortName: GroupStringOperators
        territoryName: StringOperators
        "The administrator id of the responsible person; a chosen person stands for the whole team."
        assigneeId: StringOperators
        _and: [FadingCustomerFilterParameter!]
        _or: [FadingCustomerFilterParameter!]
    }

    enum FadingSortField {
        lastShipmentDate
        daysSince
        gapsSinceLast
    }

    input FadingCustomerSort {
        field: FadingSortField!
        dir: SortOrder!
    }

    input FadingCustomerListOptions {
        take: Int
        skip: Int
        "Substring of the customer name or ERP id."
        search: String
        "Empty means every state."
        states: [FadingState!]
        filter: FadingCustomerFilterParameter
        "Without it the largest gap since the last shipment comes first."
        sort: FadingCustomerSort
    }

    extend type Query {
        "Needs ReadTerritories and ReadAnalytics; customers of the caller's territories and reporting team, figures from the analytics service."
        fadingCustomers(options: FadingCustomerListOptions): FadingCustomerList!
    }
`;
