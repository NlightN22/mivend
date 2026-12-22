// GraphQL SDL fragment of the admin API extension (combined in admin.schema.ts).
export const reportTypes = `
    type VariantUnitHealth {
        "Variants that name a default sales unit."
        total: Int!
        "Of those, variants whose unit has not arrived on the unit stream (unit fields stay empty until it does)."
        unitMissing: Int!
    }

    type OrderCheckHealthRow {
        checkCode: String!
        "Reason from the finding facts, e.g. line-organization-stock-short; null when the check has one."
        reason: String
        orderCount: Int!
        "Of those, orders whose stored result is marked stale (needs recompute)."
        staleOrderCount: Int!
    }

    type ContractVersionDrift {
        installed: String!
        latest: String
        "UP_TO_DATE | BEHIND | AHEAD | UNKNOWN (latest version could not be looked up)."
        status: String!
    }

    type IntegrationUnsentOrderHealth {
        "failed | waiting"
        kind: String!
        count: Int!
        "Orders older than the rule (exchange-attention-rule.ts)."
        stuck: Int!
        oldestAt: DateTime
        attention: Boolean!
    }

    type IntegrationOutboxHealth {
        eventType: String!
        pending: Int!
        failed: Int!
        "Events that could not be built and were never published (issue #200)."
        skipped: Int!
        "Sends held by an order check policy (not counted in skipped)."
        held: Int!
        oldestPendingAt: DateTime
        lastPublishedAt: DateTime
        lastError: String
        lastErrorAt: DateTime
        lastSkipReason: String
        "Rows that need a person: failed, pending too long or retried too often (rule in exchange-attention-rule.ts)."
        stuck: Int!
        maxRetryCount: Int!
        nextRetryAt: DateTime
        attention: Boolean!
        "contract = schema from the shared contract package, local = this plugin's own copy."
        schemaSource: String
    }

    type IntegrationStreamHealthReport {
        contractVersion: String!
        versionDrift: ContractVersionDrift!
        streams: [IntegrationStreamHealth!]!
    }

    type KafkaTopicLag {
        topic: String!
        stream: String!
        totalLag: String
        polledAt: DateTime!
        partitions: [KafkaTopicLagPartition!]!
    }

`;
