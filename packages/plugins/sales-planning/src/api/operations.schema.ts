// SDL fragment composed in admin.schema.ts.
export const operationsSdl = `
    "What the caller may do in the plan registry, for hiding controls."
    type SalesPlanCapabilities {
        "True for a department head with a department, the general director and a superadmin; false for a manager."
        canCreate: Boolean!
    }

    extend type Query {
        salesPlanCapabilities: SalesPlanCapabilities!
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
