import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const productScopeSchema: DocumentNode = gql`
    enum ProductScopeRuleKind {
        brand
        category
        sku
    }

    type ProductScopeRule {
        exclude: Boolean!
        kind: ProductScopeRuleKind!
        "Manufacturer, collection or product ids according to kind."
        ids: [ID!]!
    }

    type ProductScopeVersion {
        uuid: String!
        version: Int!
        "draft | published | retired"
        state: String!
        "The publication day; null for a draft."
        validFrom: String
        "The day it stopped applying (exclusive); null while current."
        validTo: String
        rules: [ProductScopeRule!]!
        note: String
        publishedAt: DateTime
        retiredAt: DateTime
    }

    type ProductScope {
        uuid: String!
        number: String!
        name: String!
        "active | retired"
        status: String!
        createdAt: DateTime!
        publishedVersion: Int
        draftVersion: Int
        "Newest first."
        versions: [ProductScopeVersion!]!
    }

    type ProductScopeList {
        items: [ProductScope!]!
        totalItems: Int!
    }

    input ProductScopeFilterParameter {
        number: StringOperators
        name: StringOperators
        status: StringOperators
        createdAt: DateOperators
        _and: [ProductScopeFilterParameter!]
        _or: [ProductScopeFilterParameter!]
    }

    input ProductScopeSortParameter {
        number: SortOrder
        name: SortOrder
        status: SortOrder
        createdAt: SortOrder
    }

    input ProductScopeListOptions {
        take: Int
        skip: Int
        "Substring of the name or number."
        search: String
        filter: ProductScopeFilterParameter
        sort: ProductScopeSortParameter
    }

    input ProductScopeRuleInput {
        exclude: Boolean!
        kind: ProductScopeRuleKind!
        ids: [ID!]!
    }

    extend type Query {
        productScopes(options: ProductScopeListOptions): ProductScopeList!
        productScope(uuid: String!): ProductScope
    }

    extend type Mutation {
        createProductScope(name: String!): ProductScope!
        "Replaces the draft rows; without rows it opens a draft cloned from the latest published version."
        saveProductScopeDraft(
            scopeUuid: String!
            rules: [ProductScopeRuleInput!]
            note: String
        ): ProductScope!
        publishProductScopeVersion(scopeUuid: String!, version: Int!): ProductScope!
        retireProductScope(scopeUuid: String!): ProductScope!
    }
`;
