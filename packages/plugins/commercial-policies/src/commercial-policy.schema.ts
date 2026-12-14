import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const commercialPolicySchema: DocumentNode = gql`
    type CommercialPolicyScopeRef {
        id: ID!
        label: String!
    }

    type CommercialPolicyScopePart {
        "customers: all | partners | counterparty-groups; products: all | facet-values"
        kind: String!
        refs: [CommercialPolicyScopeRef!]!
    }

    type CommercialPolicyScope {
        customers: CommercialPolicyScopePart!
        products: CommercialPolicyScopePart!
    }

    type CommercialPolicyRules {
        "Compatibility: largest-benefit | priority | cap | stacking | exclusive | best-deal | group-exclusive"
        mode: String
        stepOrder: [String!]
        capPercent: Float
        steps: [String!]
        "Limit: rate-cap | benefit-cap-order | benefit-cap-partner | benefit-cap-period | total-budget | application-count | min-margin"
        type: String
        percent: Float
        "Minor units."
        amount: Float
        count: Int
        "block | approval | stop-benefit | forecast-only"
        onExhaustion: String
    }

    type CommercialPolicyVersion {
        id: ID!
        uuid: String!
        policyUuid: String!
        number: String!
        kind: String!
        version: Int!
        revision: Int!
        "draft | published | retired"
        status: String!
        name: String!
        validFrom: String!
        validTo: String!
        precedence: Int!
        scope: CommercialPolicyScope!
        rules: CommercialPolicyRules!
        "applied: the price calculation takes a published version into account; not-applied: it is only recorded."
        enforcement: String!
        publishedAt: DateTime
        retiredAt: DateTime
    }

    type CommercialPolicy {
        uuid: String!
        number: String!
        kind: String!
        "Newest first."
        versions: [CommercialPolicyVersion!]!
    }

    type CommercialPolicyVersionList {
        items: [CommercialPolicyVersion!]!
        totalItems: Int!
    }

    input CommercialPolicyVersionListOptions {
        take: Int
        skip: Int
        "Substring of the name or number."
        search: String
        filter: CommercialPolicyVersionFilterParameter
        sort: CommercialPolicyVersionSortParameter
    }

    "Filtered on the server; field names are a fixed whitelist."
    input CommercialPolicyVersionFilterParameter {
        number: StringOperators
        name: StringOperators
        status: StringOperators
        validFrom: DateOperators
        validTo: DateOperators
        precedence: NumberOperators
        version: NumberOperators
        _and: [CommercialPolicyVersionFilterParameter!]
        _or: [CommercialPolicyVersionFilterParameter!]
    }

    input CommercialPolicyVersionSortParameter {
        number: SortOrder
        name: SortOrder
        status: SortOrder
        validFrom: SortOrder
        validTo: SortOrder
        precedence: SortOrder
        version: SortOrder
    }

    input CommercialPolicyScopeInput {
        customerKind: String!
        "Partner uuids or counterparty group ids, according to customerKind."
        customerIds: [String!]!
        productKind: String!
        facetValueIds: [String!]!
    }

    input CommercialPolicyRulesInput {
        mode: String
        stepOrder: [String!]
        capPercent: Float
        steps: [String!]
        type: String
        percent: Float
        amount: Float
        count: Int
        onExhaustion: String
    }

    input SaveCommercialPolicyDraftInput {
        "Omitted to create a policy."
        uuid: String
        kind: String!
        name: String!
        validFrom: String!
        validTo: String!
        precedence: Int!
        scope: CommercialPolicyScopeInput!
        rules: CommercialPolicyRulesInput!
        "Revision of the draft being edited; omitted when the policy has no draft."
        expectedRevision: Int
    }

    extend type Query {
        commercialPolicyVersions(
            kind: String!
            options: CommercialPolicyVersionListOptions
        ): CommercialPolicyVersionList!
        commercialPolicy(uuid: String!): CommercialPolicy
    }

    extend type Mutation {
        saveCommercialPolicyDraft(input: SaveCommercialPolicyDraftInput!): CommercialPolicy!
        publishCommercialPolicy(uuid: String!, expectedRevision: Int!): CommercialPolicy!
        retireCommercialPolicy(uuid: String!): CommercialPolicy!
    }
`;
