// GraphQL SDL fragment of the admin API extension (combined in admin.schema.ts).
export const operations = `
    type CharacteristicFilterKey {
        key: String!
        "number, boolean, text or reference"
        kind: String!
        count: Int!
        min: Float
        max: Float
        sampleValues: [String!]!
    }

    extend type Query {
        "Characteristic keys usable as filters: kind, product count, number range and sample text values (issue #453)."
        characteristicFilterKeys: [CharacteristicFilterKey!]!
        "Product photos still pending or failed, newest first (issue #181)."
        problemProductPhotos(options: ProductPhotoListOptions): ProductPhotoList!
        "Dead-lettered inbound Kafka events, newest first — for the manager-portal dashboard's integration-health panel (issue #76)."
        failedIntegrationInboxEvents(
            options: FailedIntegrationInboxEventListOptions
        ): FailedIntegrationInboxEventList!
        failedIntegrationInboxSummary: [FailedIntegrationInboxStreamSummary!]!
        "Non-blocking VAT-code review flags raised while importing products, newest first (issue #79)."
        recentProductTaxCodeFlags(options: ProductTaxCodeFlagListOptions): ProductTaxCodeFlagList!
        "Open entity-completeness discrepancies against Integration Service's reconciliation summary (issue #84), newest first."
        openErpReconciliationIssues(
            options: OpenErpReconciliationIssueListOptions
        ): ErpReconciliationIssueList!
        "Per compared aggregate: comparison state (in-sync, seeding, converging, stalled), the filter both sides count with, counts, gap, explained gap and the last healing outcome (issue #410)."
        erpReconciliationStates: [ErpReconciliationKindState!]!
        "Active trading points with no coordinates (ERP-sourced or legacy), for backfill (issue #315)."
        tradingPointsWithoutLocation(
            options: OpenErpReconciliationIssueListOptions
        ): TradingPointList!
        "Trading points whose mivend record differs from the last state the ERP sent (people edited them; issue #328)."
        tradingPointsDifferingFromErp(
            options: OpenErpReconciliationIssueListOptions
        ): TradingPointList!
        "Trading points the ERP never sent: customer-created and not yet confirmed by the ERP (issue #328). A customer-added point does not leave this list on its own, because the ERP assigns its own id; the list is informational, not an alarm."
        tradingPointsNotConfirmedByErp(
            options: OpenErpReconciliationIssueListOptions
        ): TradingPointList!
        "Counterparties whose portal-owned fields differ from the last state the ERP sent (people edited them; issue #368)."
        counterpartiesDifferingFromErp(
            options: OpenErpReconciliationIssueListOptions
        ): CounterpartyList!
        "Counterparties edited here whose latest version the ERP has not echoed back yet (issue #368)."
        counterpartiesNotConfirmedByErp(
            options: OpenErpReconciliationIssueListOptions
        ): CounterpartyList!
        "Counterparties with an owner or team member whose Administrator has no ERP user link; that manager is left out of what is sent to the ERP (issue #368)."
        counterpartiesWithUnlinkedManagers(
            options: OpenErpReconciliationIssueListOptions
        ): CounterpartyList!
        "Per-topic/per-partition Kafka consumer lag for every inbound ERP stream (issue #91), as of the last scheduled poll."
        kafkaConsumerLag: [KafkaTopicLag!]!
        "ERP exchange health read from the Integration Service on a schedule (issue #386); UNKNOWN with a reason when it cannot be read."
        exchangeHealth: ExchangeHealthReport!
        "Live count of not-yet-fully-processed IntegrationInboxEvent rows per stream (pending/processing/failed) — a different number from Kafka lag: these rows were already consumed and committed, this is Postgres-side processing backlog."
        integrationInboxBacklog: [IntegrationInboxBacklogByStream!]!
        "One row per stream: union of the event contract, configured topics and inbox rows, with Kafka lag, inbox backlog and drift (issue #195)."
        integrationStreamHealth: IntegrationStreamHealthReport!
        "Outbound events written to the outbox per event type: not yet published, dead-lettered, oldest pending age, last error."
        integrationOutboxHealth: [IntegrationOutboxHealth!]!
        "The thresholds that mark a stuck exchange row (issue #525)."
        exchangeAttentionRules: [ExchangeAttentionRule!]!
        "How many variants reference a unit that has not arrived (soft link, issue #200)."
        variantUnitHealth: VariantUnitHealth!
        "Orders currently refused by the ERP (Order.customFields.erpStatus = REJECTED), issue #204."
        rejectedOrderCount: Int!
        "Portal orders without an order.confirmed: reservation FAILED, or waiting for the manager (issue #525)."
        integrationUnsentOrderHealth: [IntegrationUnsentOrderHealth!]!
        "Orders with a failing ERP-requirement check, per check code and reason (issue #237)."
        orderCheckHealth: [OrderCheckHealthRow!]!
        "Failed and no-op inbox rows, newest first, server-side filtered/sorted/paginated (issue #200)."
        integrationInboxIssues(
            options: IntegrationInboxIssueListOptions
        ): IntegrationInboxIssueList!
        "Failed and skipped outbox rows, newest first, server-side filtered/sorted/paginated (issue #200)."
        integrationOutboxProblems(
            options: IntegrationOutboxProblemListOptions
        ): IntegrationOutboxProblemList!
        "Typeahead for the inbox stream and the outbox event type filters: registered values, best match first. list is inbox or outbox."
        integrationEventFilterSuggestions(
            list: String!
            prefix: String!
            limit: Int
        ): [String!]!
    }

    extend type Mutation {
        "Changes one exchange attention threshold, a whole number from 1 to 100000 (issue #525). Needs ManageErpIntegration."
        setExchangeAttentionRule(code: String!, value: Int!): ExchangeAttentionRule!
        "Asks Integration Service to re-publish dead-lettered inbox entities (1 to 100 row ids); replayed rows become resolved. Needs RecoverIntegrationEvents."
        replayFailedIntegrationInbox(ids: [ID!]!): [IntegrationInboxReplayResult!]!
        "Resolves a failed inbox row that can never be replayed (e.g. undecodable, no entity id) with a required reason; the row leaves the failures list permanently. Needs RecoverIntegrationEvents."
        dismissFailedIntegrationInbox(id: ID!, reason: String!): Boolean!
        "Asks Integration Service to re-publish one photo (fresh download link) and resets its attempt counter (issue #181)."
        replayProductPhoto(id: ID!): ProductPhoto!
        "Manually runs the reconciliation comparison against Integration Service immediately, instead of waiting for the daily ScheduledTask (issue #84) — same ReconciliationService.runComparison the scheduled run uses, recorded with triggeredBy='manual' and the calling administrator's id."
        runErpReconciliation: ErpReconciliationRunResult!
        "Marks an open ErpReconciliationIssue as resolved by a human, with a required free-text resolution note — never auto-resolved."
        resolveErpReconciliationIssue(id: ID!, resolution: String!): ErpReconciliationIssue!
        "Returns outbox rows that gave up publishing (status failed) to pending so the next sweep retries them. Returns how many moved (issue #200)."
        requeueFailedIntegrationOutbox(ids: [ID!]!): Int!
        "Rebuilds the event of a skipped outbox row from its source data (issue #200)."
        rebuildSkippedIntegrationOutbox(id: ID!): RebuildSkippedOutcome!
    }
`;
