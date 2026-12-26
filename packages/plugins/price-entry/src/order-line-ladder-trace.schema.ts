import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const orderLineLadderTraceSchema: DocumentNode = gql`
    """
    Staff only, nothing is written. What the live pricing pass sees for one line of a draft order: the price type, the
    facets and piece weight it measures, the secured quantity and every rule it weighed with the reason.
    """
    type OrderLineLadderTrace {
        orderLineId: ID!
        variantId: ID!
        "Null when the line has no price in the resolved price type."
        priceTypeCode: String
        basePrice: Int
        percent: Float
        customerPrice: Int
        "facetCode:valueCode of the variant and its product; the manufacturer is the synthetic facet 'manufacturer'."
        facets: [String!]!
        pieceWeightKg: Float!
        orderedQuantity: Int!
        "Null when no quantity can be secured for this order."
        securedQuantity: Int
        candidates: [PriceDecisionCandidate!]!
        truncated: Boolean!
    }

    extend type Query {
        "A draft order (Draft, AddingItems) is priced now; any other order answers an empty list."
        orderLineLadderTrace(orderId: ID!): [OrderLineLadderTrace!]!
    }
`;
