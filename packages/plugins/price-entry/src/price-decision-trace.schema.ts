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
    }

    """
    The price decision of one order line, fixed when the order was confirmed. Staff only; never part of the Shop API.
    """
    type OrderLineDecisionTrace {
        orderLineId: ID!
        orderVersion: String!
        kind: String!
        ruleId: String
        ruleVersion: String
        priceTypeCode: String
        basePrice: Int!
        percent: Float
        unitPrice: Int!
        quantity: Int!
        unitAmount: Int!
        lineAmount: Float!
        candidates: [PriceDecisionCandidate!]!
        candidatesTruncated: Boolean!
        confirmedAt: DateTime!
    }

    extend type Query {
        orderLineDecisionTrace(orderId: ID!): [OrderLineDecisionTrace!]!
    }
`;
