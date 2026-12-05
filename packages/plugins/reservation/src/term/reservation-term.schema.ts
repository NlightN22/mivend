import gql from 'graphql-tag';

import { ORDER_CONFIRM_BLOCKERS } from '../order-confirmability.types';

export const adminReservationTermSchema = gql`
    "A manual reservation term sent to the approvals service (docs/reservation-policy.md)."
    type ReservationTermRequest {
        id: ID!
        number: String!
        "confirm (first reservation by a manager) or extend (a later end date)."
        kind: String!
        "submitted, approved, rejected, returned, cancelled or failed."
        status: String!
        "Days added to the current end date; for confirm the typed days."
        requestedDays: Int!
        totalDays: Int!
        currentExpiresAt: DateTime
        targetExpiresAt: DateTime
        justification: String
        statusReason: String
        "For failed: delivery, rejected-body or total-above-cap."
        failureCode: String
        "For approved: applied, order-cancelled, no-active-reservation, already-longer, date-passed or reserve-refused."
        applyOutcome: String
        createdAt: DateTime!
        decidedAt: DateTime
    }

    "Why a staff confirmation of an order is not possible."
    enum OrderConfirmBlocker {
        ${ORDER_CONFIRM_BLOCKERS.join('\n        ')}
    }

    type OrderConfirmability {
        allowed: Boolean!
        reasons: [OrderConfirmBlocker!]!
    }

    type OrderReservationEnd {
        orderId: ID!
        endsAt: DateTime!
    }

    extend type Query {
        "Whether the caller can confirm one visible order now, by the gates of confirmOrder; reads only."
        orderConfirmability(orderId: ID!): OrderConfirmability!
        "Manual reservation term requests of one visible order, newest first."
        orderReservationTermRequests(orderId: ID!): [ReservationTermRequest!]!
        "Latest end of our active reservation for each of the visible orders that has one (up to 100 ids)."
        orderReservationEnds(orderIds: [ID!]!): [OrderReservationEnd!]!
    }

    extend type Mutation {
        "Files the typed term for approval; the order is reserved once approved. An already reserved order is only stamped and returned."
        confirmOrder(orderId: ID!, reservationDays: Int!, justification: String): [Reservation!]!
        "Files a new end date (YYYY-MM-DD) of the active reservation for approval."
        extendOrderReservation(
            orderId: ID!
            newEndDate: String!
            justification: String!
        ): ReservationTermRequest!
        "Sends a failed request again as its next version."
        resendReservationTermRequest(requestId: ID!): ReservationTermRequest!
    }
`;
