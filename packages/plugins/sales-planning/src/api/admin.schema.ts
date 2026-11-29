import { gql } from 'graphql-tag';

export const adminApiExtensions = gql`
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
        "Sum of the child lines of the same metric; remainder = amount - allocated, negative when over allocated."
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

    input CreateSalesPlanInput {
        periodStart: DateTime!
        periodEnd: DateTime!
        departmentErpId: String!
        ownerAdministratorId: String
        parentPlanId: ID
        basis: SalesPlanBasis!
    }

    extend type Query {
        "Plans visible to the caller (own lines for a manager, the department subtree for a head, all for a director)."
        salesPlans(options: ListQueryOptions): SalesPlanList!
        salesPlan(id: ID!): SalesPlan
        salesPlanVersions(planId: ID!): [SalesPlanVersion!]!
        "Lines of one version, only those inside the caller's scope; a parent outside the scope is shown as a read-only total."
        salesPlanLines(versionId: ID!, parentLineId: ID, skip: Int, take: Int): [SalesPlanLine!]!
        salesPlanMetrics: [SalesPlanMetric!]!
        "Fact of the plan basis from the analytics service over the plan's period and the lines in scope."
        salesPlanFact(versionId: ID!): SalesPlanFact!
        salesPlanVersionDiff(fromVersionId: ID!, toVersionId: ID!): [SalesPlanVersionDiffRow!]!
    }

    extend type Mutation {
        createSalesPlan(input: CreateSalesPlanInput!): SalesPlan!
        saveSalesPlanLines(versionId: ID!, lines: [SalesPlanLineInput!]!): SalesPlanVersion!
        "Bottom-up: a line owner proposes an amount for an own line of a draft version."
        proposeSalesPlanLines(versionId: ID!, proposals: [SalesPlanLineProposalInput!]!): SalesPlanVersion!
        reviseSalesPlan(planId: ID!, justification: String): SalesPlanVersion!
        submitSalesPlanVersion(versionId: ID!): SalesPlanVersion!
        cancelSalesPlanDraft(versionId: ID!): SalesPlanVersion!
    }
`;
