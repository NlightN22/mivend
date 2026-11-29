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
        "Sum of the child lines in the caller's scope; remainder = amount - allocated, negative when over allocated."
        allocated: Money!
        remainder: Money!
        "False when the caller may read the line but not change it (a manager edits only own customers)."
        editable: Boolean!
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
        departmentErpId: String!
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
        "Fact of the plan basis from the analytics service; rows of the top-level lines, or of the children of parentLineId."
        salesPlanFact(versionId: ID!, parentLineId: ID): SalesPlanFact!
        salesPlanVersionDiff(fromVersionId: ID!, toVersionId: ID!): [SalesPlanVersionDiffRow!]!
    }

    extend type Mutation {
        createSalesPlan(input: CreateSalesPlanInput!): SalesPlan!
        saveSalesPlanLines(versionId: ID!, lines: [SalesPlanLineInput!]!): SalesPlanVersion!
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
        submitSalesPlanVersion(versionId: ID!): SalesPlanVersion!
        cancelSalesPlanDraft(versionId: ID!): SalesPlanVersion!
    }
`;
