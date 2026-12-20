import gql from 'graphql-tag';

export const priceDecisionTraceSchema = gql`
    "A rule considered for one order line and why it won, lost or did not apply."
    type PriceDecisionCandidate {
        kind: String!
        ruleId: String!
        ruleVersion: String!
        percent: Float!
        applicable: Boolean!
        reason: String!
        have: Float
        need: Float
        "special-terms, marketing or operative; empty on a trace stored before steps existed."
        step: String
        "The largest benefit of its step, whether or not that step won overall."
        stepWinner: Boolean
        "Stacked discounts: the unit price after this step was applied."
        runningPrice: Int
    }

    """
    The price decision of one order line, fixed when the order was confirmed. Staff only; never part of the Shop API.
    """
    type OrderLineDecisionTrace {
        orderLineId: ID!
        confirmationNo: Int!
        isCurrentSet: Boolean!
        kind: String!
        "The rule's ERP id, or manual-price."
        ruleId: String
        ruleVersion: String
        setterErpId: String
        priceTypeCode: String
        basePrice: Int!
        percent: Float
        "The price the confirmation pass computed."
        unitPrice: Int!
        "The price the line carried at that moment; differs from unitPrice only when the two disagreed."
        storedUnitPrice: Int!
        captureMismatch: Boolean!
        "True while the line still carries the price it had at confirmation."
        matchesCurrentPrice: Boolean!
        "True while every line of this set matches and the set covers every line of the order."
        setMatchesCurrentPrices: Boolean!
        quantity: Int!
        unitAmount: Int!
        lineAmount: Float!
        "The line's share of the order-level discount, for the whole line; 0 on a manual price or an older trace."
        orderDiscountShare: Int!
        candidates: [PriceDecisionCandidate!]!
        candidatesTruncated: Boolean!
        confirmedAt: DateTime!
    }

    extend type Query {
        "The newest confirmation set of the order, or every set with allSets."
        orderLineDecisionTrace(orderId: ID!, allSets: Boolean): [OrderLineDecisionTrace!]!
    }
`;
