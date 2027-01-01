// SDL fragment composed in admin.schema.ts: slice sets, KPI definitions and the KPIs a plan version froze.
export const kpisSdl = `
    enum SalesSliceDimension {
        brand
        productGroup
        customerGroup
        priceType
        organization
        "Products selected by dated include and exclude rules instead of a member list."
        product
    }

    "A named slice defined centrally: dated members of one dimension, or for the product dimension dated product rules."
    type SalesSliceSet {
        id: ID!
        uuid: String!
        code: String!
        name: String!
        dimension: SalesSliceDimension!
        "Members valid today."
        activeMemberCount: Int!
        "Product rules valid today (product sets only)."
        activeRuleCount: Int!
        createdAt: DateTime!
        "draft or approved; only an approved set can be a KPI filter."
        status: String!
        "The latest approval request of the set."
        approval: SalesSliceSetApproval
    }

    type SalesSliceSetApproval {
        number: String!
        "pending, approved, rejected, returned or stale."
        status: String!
        comment: String
        decidedAt: DateTime
    }

    type SalesSliceSetPage {
        items: [SalesSliceSet!]!
        totalItems: Int!
    }

    "A member starts on the first day of a month and ends on the last day of one; validTo null = open."
    type SalesSliceMember {
        id: ID!
        setId: ID!
        subjectId: String!
        "Name from the master (brand, product group, customer group, price type, organization); null when the master has no name."
        subjectName: String
        "Names of the ancestor groups, outermost first, joined by a slash; empty for a top-level member or a flat dimension."
        subjectPath: String!
        "Number of ancestor groups."
        subjectDepth: Int!
        validFrom: DateTime!
        validTo: DateTime
    }

    type SalesSliceMemberPage {
        items: [SalesSliceMember!]!
        totalItems: Int!
    }

    type SalesSliceSubjectOption {
        subjectId: String!
        name: String!
        "Names of the ancestor groups, outermost first, joined by a slash; empty for a top-level member or a flat dimension."
        path: String!
        "Number of ancestor groups."
        depth: Int!
    }

    input SalesSliceSetListOptions {
        take: Int
        skip: Int
        "Substring of the name or the code."
        search: String
        dimension: SalesSliceDimension
    }

    input SalesSliceMemberListOptions {
        take: Int
        skip: Int
        "Substring of the member's name, or its exact id."
        search: String
        "Only members valid on this day."
        asOf: DateTime
    }

    input CreateSalesSliceSetInput {
        "Optional: generated from the name when empty."
        code: String
        name: String!
        dimension: SalesSliceDimension!
    }

    input SalesSliceMemberInput {
        subjectId: String!
        validFrom: DateTime!
        validTo: DateTime
    }

    type SalesPlanKpiFilter {
        dimension: SalesSliceDimension!
        setCode: String!
        setName: String!
    }

    "A plannable measure; data, defined by the owner in settings. Every edit bumps definitionVersion."
    type SalesPlanKpi {
        code: String!
        name: String!
        "money, or count (a number of active units; never summed across months)."
        unit: String!
        additive: Boolean!
        "The analytics measure of the fact (turnover: orders or sales net of returns by the plan basis; activeUnits: the count unit); null = no fact."
        factSource: String
        "False without a fact source and, so far, for activeUnits."
        factAvailable: Boolean!
        filters: [SalesPlanKpiFilter!]!
        validFrom: DateTime
        validTo: DateTime
        active: Boolean!
        definitionVersion: Int!
        "What date the fact is counted on: business_date."
        timeSemantics: String!
        "Who a fact is credited to: primary_owner_by_date."
        attributionPolicy: String!
        "partner, territory, manager"
        supportedDimensions: [String!]!
        "Count KPIs only."
        count: SalesPlanKpiCount
    }

    "What a count KPI counts: counterparties with net shipments in a calendar month."
    type SalesPlanKpiCount {
        "counterparty | delivery-point"
        countingUnit: String!
        "calendarMonth"
        window: String!
        "Minor units; null = any positive net shipment."
        thresholdAmount: Money
    }

    input SalesPlanKpiFilterInput {
        setCode: String!
    }

    input SalesPlanKpiInput {
        "Optional on create (generated from the name); ignored on update."
        code: String
        name: String!
        unit: String
        additive: Boolean!
        factSource: String
        "At most one set per dimension."
        filters: [SalesPlanKpiFilterInput!]
        validFrom: DateTime
        validTo: DateTime
        "Count KPIs only: minor units, positive; empty = any positive net shipment."
        countThresholdAmount: Money
        "Count KPIs only: counterparty (default) or delivery-point; a territory can plan both."
        countingUnit: String
        "Optional; an edit keeps the current value, a create takes the default."
        timeSemantics: String
        attributionPolicy: String
        supportedDimensions: [String!]
    }

    type SalesPlanVersionKpiFilter {
        dimension: SalesSliceDimension!
        setCode: String!
        setName: String!
        "How many distinct members were valid in the plan period when the plan froze the set (they are frozen per month)."
        memberCount: Int!
        "Product rules valid in the plan period as the plan froze them (product sets only)."
        ruleCount: Int!
    }

    "A KPI as the plan version froze it; later edits of the KPI or its sets do not change it."
    type SalesPlanVersionKpi {
        code: String!
        name: String!
        unit: String!
        additive: Boolean!
        factSource: String
        definitionVersion: Int!
        count: SalesPlanKpiCount
        filters: [SalesPlanVersionKpiFilter!]!
    }

    extend type Query {
        "KPI definitions; inactive ones only for a caller who manages KPIs."
        salesPlanKpis(includeInactive: Boolean, search: String): [SalesPlanKpi!]!
        "The KPIs a version froze, with the size of their sets."
        salesPlanVersionKpis(versionId: ID!): [SalesPlanVersionKpi!]!
        salesSliceSets(options: SalesSliceSetListOptions): SalesSliceSetPage!
        "One set by exactly one of id or code; an unknown one is a not-found error."
        salesSliceSet(id: ID, code: String): SalesSliceSet!
        salesSliceSetMembers(setId: ID!, options: SalesSliceMemberListOptions): SalesSliceMemberPage!
        "Picker for the members of a set: names from the real masters, at most 20."
        salesSliceSubjectOptions(
            dimension: SalesSliceDimension!
            search: String
            take: Int
        ): [SalesSliceSubjectOption!]!
    }

    extend type Mutation {
        createSalesSliceSet(input: CreateSalesSliceSetInput!): SalesSliceSet!
        renameSalesSliceSet(id: ID!, name: String!): SalesSliceSet!
        "Asks the approvals service to approve a draft set; asking again while it waits returns the same request."
        requestSalesSliceSetApproval(id: ID!): SalesSliceSet!
        "Adds up to 500 members; whole months, no overlap with the same member."
        addSalesSliceMembers(setId: ID!, members: [SalesSliceMemberInput!]!): [SalesSliceMember!]!
        "Ends a member on the last day of a month: earlier than before and not before the end of the current month (history is not rewritten)."
        endSalesSliceMember(memberId: ID!, validTo: DateTime!): SalesSliceMember!
        "Removes a member that has not started yet."
        removeSalesSliceMember(memberId: ID!): Boolean!
        createSalesPlanKpi(input: SalesPlanKpiInput!): SalesPlanKpi!
        "An edit bumps the definition version; plans already created keep what they froze."
        updateSalesPlanKpi(code: String!, input: SalesPlanKpiInput!): SalesPlanKpi!
        setSalesPlanKpiActive(code: String!, active: Boolean!): SalesPlanKpi!
    }
`;
