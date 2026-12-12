import gql from 'graphql-tag';

export const priceDecisionTraceSchema = gql`
    "One criterion of a rule's scope and why it did or did not match the subject."
    type PriceDecisionCriterion {
        sliceKey: String!
        operator: String!
        exclude: Boolean!
        "matched, not_matched or unknown."
        result: String!
        reason: String!
    }

    "The saved scope of a rule, pinned at the version and slice definitions it was evaluated with."
    type PriceDecisionCandidateScope {
        uuid: String!
        version: Int!
        definitionVersions: JSON!
        "matched, not_matched or unknown."
        result: String!
        criteria: [PriceDecisionCriterion!]!
    }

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
        "Waterfall step: special-terms, marketing or operative."
        step: String
        "The largest benefit inside its step, whether or not the step won overall."
        stepWinner: Boolean
        "Only on a rule that has a scope."
        scope: PriceDecisionCandidateScope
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
        candidates: [PriceDecisionCandidate!]!
        candidatesTruncated: Boolean!
        confirmedAt: DateTime!
    }

    extend type Query {
        "The newest confirmation set of the order, or every set with allSets."
        orderLineDecisionTrace(orderId: ID!, allSets: Boolean): [OrderLineDecisionTrace!]!
    }
`;
