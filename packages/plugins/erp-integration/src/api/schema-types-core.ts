// GraphQL SDL fragment of the admin API extension (combined in admin.schema.ts).
export const coreTypes = `
    # Backs the Product.manufacturer relation customField (vendure-config.ts) — issue #116
    # registered the entity but never declared this type, which @vendure/core's own
    # addGraphQLCustomFields validates exists at schema-build time. Missed by every automated
    # check here (a green make test/make lint doesn't build the real GraphQL schema), only
    # surfaced when @vendure/dashboard's own standalone schema-generator tried to build it for
    # this issue's unrelated Dashboard work (issue #119 Phase 1).
    type Manufacturer {
        id: ID!
        externalId: String!
        name: String
    }

    type FailedIntegrationInboxEvent {
        id: ID!
        stream: String!
        entityId: String!
        lastError: String
        attempts: Int!
        firstFailedAt: DateTime
        updatedAt: DateTime!
    }

    type FailedIntegrationInboxStreamSummary {
        stream: String!
        failedCount: Int!
        oldestFailedAt: DateTime
    }

    type FailedIntegrationInboxEventList {
        items: [FailedIntegrationInboxEvent!]!
        totalItems: Int!
    }

    input FailedIntegrationInboxEventListOptions {
        take: Int
        skip: Int
    }

    type ProductTaxCodeFlag {
        id: ID!
        externalProductId: String!
        rawVatCode: String!
        reason: String!
        detail: String!
        detectedAt: DateTime!
    }

    type ProductTaxCodeFlagList {
        items: [ProductTaxCodeFlag!]!
        totalItems: Int!
    }

    input ProductTaxCodeFlagListOptions {
        take: Int
        skip: Int
    }

    type ErpReconciliationIssue {
        id: ID!
        issueType: String!
        aggregateType: String!
        ourCount: Int!
        theirActiveCount: Int!
        detectedAt: DateTime!
        status: String!
        resolution: String
        triggeredBy: String!
        triggeredByAdministratorId: ID
    }

    type ErpReconciliationKindState {
        aggregateType: String!
        "in-sync | seeding | converging | stalled"
        state: String!
        reason: String
        "The predicate the local count and the upstream request share."
        filter: String!
        ourCount: Int!
        theirCount: Int!
        "Upstream minus local."
        gap: Int!
        "Part of the gap upstream answered not_found for; a legitimate difference."
        explainedGap: Int!
        seedingSince: DateTime
        seedingAlarm: Boolean!
        lastRunAt: DateTime!
        healAttempts: Int!
        healRequestedAt: DateTime
        healOutcome: String
        healDetail: String
        "true: republished for real; false: dry run only; null: never ran."
        healRealRun: Boolean
    }

    type ErpReconciliationIssueList {
        items: [ErpReconciliationIssue!]!
        totalItems: Int!
    }

    type TradingPointList {
        items: [TradingPoint!]!
        totalItems: Int!
    }

    input OpenErpReconciliationIssueListOptions {
        take: Int
        skip: Int
    }

    type ErpReconciliationRunResult {
        checked: Int!
        issuesFound: Int!
        skipped: [String!]!
    }

`;
