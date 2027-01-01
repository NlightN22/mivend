// GraphQL SDL fragment of the admin API extension (combined in admin.schema.ts).
export const rebateErpTypes = `
    extend type RebateSettlementCard {
        "Why the confirmed, not yet sent settlement was not handed to the ERP (the latest recorded skip, in English); null when none."
        outboxSkipReason: String
    }

    input RebateErpOptions {
        "Settlements whose period ends from this date (inclusive)."
        periodFrom: String
        periodTo: String
        "mine | team | all, as the settlements registry."
        ownership: String
        "unanswered | rejected | versionMismatch | amountChanged | duplicate"
        anomaly: String
        take: Int
        skip: Int
    }

    "Settlements handed to the ERP grouped by the month their period ends, kind, currency and exchange state."
    type RebateErpSummaryRow {
        period: String!
        kind: String!
        currency: String!
        "notSent | blocked (recipient left the partner) | sent (no answer yet) | accepted | posted | rejected"
        state: String!
        count: Int!
        amount: Float!
        oldestSentAt: DateTime
    }

    type RebateErpSummary {
        unansweredDays: Int!
        oldestUnansweredDays: Int
        rows: [RebateErpSummaryRow!]!
    }

    type RebateErpAnomaly {
        settlementUuid: String!
        number: String!
        kind: String!
        anomaly: String!
        state: String!
        periodTo: String!
        currency: String!
        amount: Float!
        partnerId: ID
        partnerName: String
        sentAt: DateTime
        detail: String
        "True for a rejected settlement; the resend itself needs ReviewRebateSettlement."
        canResend: Boolean!
    }

    type RebateErpAnomalyList {
        items: [RebateErpAnomaly!]!
        totalItems: Int!
    }

    extend type Query {
        rebateErpSummary(options: RebateErpOptions): RebateErpSummary!
        rebateErpAnomalies(options: RebateErpOptions): RebateErpAnomalyList!
    }
`;
