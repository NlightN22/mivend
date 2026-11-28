export const consistencyTypes = `
    type ConsistencyReport implements Node {
        id: ID!
        uuid: String!
        number: Int!
        source: String!
        providerIssueId: String!
        type: String!
        severity: String!
        entityType: String!
        entityId: String!
        scope: JSON!
        expected: JSON
        actual: JSON
        details: String!
        replayable: Boolean!
        occurrences: Int!
        firstDetectedAt: DateTime!
        lastDetectedAt: DateTime!
        resolvedAt: DateTime
        status: String!
    }

    type ConsistencyReportList implements PaginatedList {
        items: [ConsistencyReport!]!
        totalItems: Int!
    }

    input ConsistencyReportListOptions {
        take: Int
        skip: Int
        sources: [String!]
        excludeSources: [String!]
        "Pinned by the open/resolved view chip."
        status: String
        types: [String!]
        excludeTypes: [String!]
        severities: [String!]
        excludeSeverities: [String!]
        entityTypes: [String!]
        excludeEntityTypes: [String!]
    }

    type ConsistencyIgnoredEntityType {
        entityType: String!
        reason: String!
    }

    type ConsistencySource {
        source: String!
        health: String!
        healthDetail: String!
        summary: JSON
        lastFinishedAt: DateTime
        lastPolledAt: DateTime
        lastSuccessAt: DateTime
        localOpenByType: JSON!
        localOpenBySeverity: JSON!
        coveredEntityTypes: [String!]!
        ignoredEntityTypes: [ConsistencyIgnoredEntityType!]!
    }

    extend type Query {
        "Collected data-drift reports from external systems, newest detection first (issue #303)."
        consistencyReports(options: ConsistencyReportListOptions): ConsistencyReportList!
        "Per-source health, last provider summary and local open counts (issue #303); empty when no source is configured."
        consistencySources: [ConsistencySource!]!
        "Typeahead for the report filters: distinct source, type or entityType values, language-forgiving prefix."
        consistencyReportFilterSuggestions(field: String!, prefix: String!, limit: Int): [String!]!
    }
`;
