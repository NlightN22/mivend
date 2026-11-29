import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const adminApiExtensions: DocumentNode = gql`
    enum SalesPlanBasis {
        orders
        sales
    }

    enum SalesPlanVersionStatus {
        draft
        submitted
        approved
        returned
        rejected
        cancelled
        superseded
    }

    enum SalesPlanLineKind {
        department
        head
        manager
        customer
        brand
    }

    "Amounts are minor units of the plan currency."
    type SalesPlanLine {
        id: ID!
        parentLineId: ID
        kind: SalesPlanLineKind!
        subjectId: String!
        subjectName: String
        metric: String!
        targetAmount: Money!
        proposalAmount: Money
        amount: Money!
        "Sum of the child lines; remainder = amount - allocated, negative when over allocated."
        allocated: Money!
        remainder: Money!
        "True when the caller may change the amounts of the line: strictly below a line they own (the plan owner: the top line too)."
        editable: Boolean!
        "True when the caller may propose an amount on the line (own line or below)."
        proposable: Boolean!
        "True when the caller may create lines under it with replaceSalesPlanLinesUnder."
        canAddChildren: Boolean!
    }

    type SalesPlanVersion {
        id: ID!
        planId: ID!
        versionNumber: Int!
        "Human number of the revision, <plan number>-NN."
        number: String!
        status: SalesPlanVersionStatus!
        basis: SalesPlanBasis!
        justification: String
        submittedAt: DateTime
        decidedAt: DateTime
        createdAt: DateTime!
    }

    type SalesPlanMetric {
        code: String!
        name: String!
        additive: Boolean!
        "False while the analytics service cannot return the fact of this metric (gross profit)."
        factAvailable: Boolean!
    }

    type SalesPlan {
        id: ID!
        uuid: String!
        number: String!
        periodStart: DateTime!
        periodEnd: DateTime!
        departmentErpId: String!
        departmentName: String
        ownerAdministratorId: String!
        ownerName: String
        parentPlanId: ID
        effectiveVersionId: ID
        latestVersion: SalesPlanVersion!
        "True when the caller may edit lines or submit a version of this plan."
        canEdit: Boolean!
        "True when the caller may change lines of this draft, each line says which (editable, proposable, canAddChildren)."
        canEditLines: Boolean!
        createdAt: DateTime!
    }

    type SalesPlanList {
        items: [SalesPlan!]!
        totalItems: Int!
    }

    "Plan against fact of one line and metric; amount is null when the service has no figure (never zero)."
    type SalesPlanFactRow {
        lineId: ID!
        metric: String!
        plan: Money!
        fact: Money
        gap: Money
        computedAt: DateTime!
    }

    type SalesPlanFact {
        versionId: ID!
        basis: SalesPlanBasis!
        rows: [SalesPlanFactRow!]!
    }

    type SalesPlanVersionDiffRow {
        lineId: ID!
        kind: SalesPlanLineKind!
        subjectId: String!
        metric: String!
        before: Money
        after: Money
    }

    input SalesPlanLineInput {
        key: String!
        parentKey: String
        kind: SalesPlanLineKind!
        subjectId: String!
        metric: String!
        targetAmount: Money!
        proposalAmount: Money
        amount: Money!
    }

    type SalesPlanCreatableDepartment {
        erpId: String!
        name: String!
        planExists: Boolean!
        "Set only when the caller may see that plan."
        existingPlanId: ID
    }

    "One line of changeSalesPlanLinesUnder. lineId set: edit that line (kind and subject stay). lineId omitted: create it; a new line carries no proposal."
    input SalesPlanLineUpsertInput {
        lineId: ID
        key: String
        parentLineId: ID
        parentKey: String
        kind: SalesPlanLineKind!
        subjectId: String!
        metric: String!
        "Required for a new line; an edit changes only the amounts that are sent."
        targetAmount: Money
        proposalAmount: Money
        amount: Money
    }

    enum SalesPlanPartKind {
        department
        head
        manager
    }

    enum SalesPlanPartStatus {
        draft
        submitted
        approved
        returned
        rejected
        cancelled
        superseded
    }

    "One submittable unit: the anchor line and everything below it. A part nobody submitted yet is a draft with no id."
    type SalesPlanPart {
        id: ID
        uuid: String
        "Human number, <plan number>-<revision of the plan>-<ordinal>; null until the first submit."
        number: String
        versionId: ID!
        anchorLineId: ID!
        kind: SalesPlanPartKind!
        anchorSubjectId: String!
        anchorName: String
        "How many times the part went up; 0 for a draft nobody submitted."
        revision: Int!
        status: SalesPlanPartStatus!
        submittedAt: DateTime
        decidedAt: DateTime
        "The approver's comment of a returned or rejected part."
        returnComment: String
        canSubmit: Boolean!
        "Why canSubmit is false: NOT_ANCHOR, NOT_OWNER, NOT_DRAFT, APPROVED, EMPTY or CHILDREN_NOT_APPROVED."
        blockedReason: String
    }

    type SalesPlanSubjectOption {
        subjectId: String!
        name: String!
    }

    input SalesPlanLineProposalInput {
        lineId: ID!
        proposalAmount: Money!
    }

    "A single-cell edit of a draft line; omitted amounts stay as they are."
    input SalesPlanLineChangeInput {
        lineId: ID!
        targetAmount: Money
        amount: Money
    }

    input CreateSalesPlanInput {
        periodStart: DateTime!
        periodEnd: DateTime!
        "Optional: the caller's own department; a department head may name only departments of the own subtree."
        departmentErpId: String
        "Only the company-wide scope may name another owner; everyone else owns what they create."
        ownerAdministratorId: String
        parentPlanId: ID
        basis: SalesPlanBasis!
    }

    type SalesPlanStatusCount {
        status: SalesPlanVersionStatus!
        count: Int!
    }

    input SalesPlanListOptions {
        take: Int
        skip: Int
        "Substring match against the plan number and the department name."
        search: String
        "Exact status of the latest version (the chips); the filter below narrows further."
        status: SalesPlanVersionStatus
        filter: SalesPlanFilterParameter
        sort: SalesPlanSortParameter
    }

    "Filtered on the server inside the caller's visible plans; field names are a fixed whitelist."
    input SalesPlanFilterParameter {
        number: StringOperators
        department: StringOperators
        departmentErpId: StringOperators
        status: StringOperators
        basis: StringOperators
        periodStart: DateOperators
        periodEnd: DateOperators
        createdAt: DateOperators
        _and: [SalesPlanFilterParameter!]
        _or: [SalesPlanFilterParameter!]
    }

    input SalesPlanSortParameter {
        number: SortOrder
        department: SortOrder
        status: SortOrder
        periodStart: SortOrder
        createdAt: SortOrder
    }

    extend type Query {
        "Plans visible to the caller (own lines for a manager, the department subtree for a head, all for a director)."
        salesPlans(options: SalesPlanListOptions): SalesPlanList!
        "Plan counts per status of the latest version for the same search and filter (the status itself is ignored), for the chips."
        salesPlanStatusCounts(options: SalesPlanListOptions): [SalesPlanStatusCount!]!
        salesPlan(id: ID!): SalesPlan
        salesPlanVersions(planId: ID!): [SalesPlanVersion!]!
        "Lines of one version and one metric, only those inside the caller's scope; a parent outside the scope is shown as a read-only total."
        salesPlanLines(
            versionId: ID!
            metric: String!
            parentLineId: ID
            skip: Int
            take: Int
        ): [SalesPlanLine!]!
        salesPlanMetrics: [SalesPlanMetric!]!
        "The parts of a version the caller sees: one per visible department, head or manager line."
        salesPlanParts(versionId: ID!): [SalesPlanPart!]!
        "Pick values for customer and brand lines (at most 20): the customers the caller sees, or manufacturers by name; other kinds are refused. subjectId is what the line stores."
        salesPlanSubjectOptions(
            kind: SalesPlanLineKind!
            search: String
            take: Int
        ): [SalesPlanSubjectOption!]!
        "Departments the caller may create a plan for, with the plan of the period when one exists; empty for a manager."
        salesPlanCreatableDepartments(
            periodStart: DateTime!
            periodEnd: DateTime!
        ): [SalesPlanCreatableDepartment!]!
        "Fact of the plan basis from the analytics service; rows of the top-level lines, or of the children of parentLineId."
        salesPlanFact(versionId: ID!, parentLineId: ID): SalesPlanFact!
        salesPlanVersionDiff(fromVersionId: ID!, toVersionId: ID!): [SalesPlanVersionDiffRow!]!
    }

    extend type Mutation {
        createSalesPlan(input: CreateSalesPlanInput!): SalesPlan!
        saveSalesPlanLines(versionId: ID!, lines: [SalesPlanLineInput!]!): SalesPlanVersion!
        "Touches only the named lines below one line: upserts edit an existing line (lineId) or create a new one (key, parentLineId or parentKey, default the target), removeLineIds delete a line with what is below it."
        changeSalesPlanLinesUnder(
            versionId: ID!
            parentLineId: ID!
            upserts: [SalesPlanLineUpsertInput!]!
            removeLineIds: [ID!]!
        ): SalesPlanVersion!
        updateSalesPlanLines(
            versionId: ID!
            changes: [SalesPlanLineChangeInput!]!
        ): SalesPlanVersion!
        "Bottom-up: a line owner proposes an amount for an own line of a draft version."
        proposeSalesPlanLines(
            versionId: ID!
            proposals: [SalesPlanLineProposalInput!]!
        ): SalesPlanVersion!
        reviseSalesPlan(planId: ID!, justification: String): SalesPlanVersion!
        "Submits the part of a line the caller answers for; the parts below must be approved first. Sending it twice is one request."
        submitSalesPlanPart(anchorLineId: ID!): SalesPlanPart!
        "Submits the department package of every top line the caller owns."
        submitSalesPlanVersion(versionId: ID!): SalesPlanVersion!
        cancelSalesPlanDraft(versionId: ID!): SalesPlanVersion!
    }
`;
