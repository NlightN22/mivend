// SDL fragment composed in admin.schema.ts.
export const operationsSdl = `
    "What the caller may do in the plan registry, for hiding controls."
    type SalesPlanCapabilities {
        "True for a department head with a department, the general director and a superadmin; false for a manager."
        canCreate: Boolean!
        "True for the company-wide scope with the right to edit plans: the only callers that may create a company plan."
        canCreateCompany: Boolean!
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
        "Pick values for partner lines (at most 20): the partners of the caller's partner scope; other kinds are refused. subjectId is what the line stores."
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
        "Product range changes that took responsibility from the primary territory of the plan and no revision covers yet (empty for other plans)."
        salesPlanRangeChanges(planId: ID!): [SalesPlanRangeChange!]!
        "Suggested amounts for the partner lines the pending range changes touch: the amount of the revision less the moved range's share of the last three months' fact. Nothing is saved; empty when the fact is unavailable."
        salesPlanRangeSuggestions(versionId: ID!): [SalesPlanRangeSuggestion!]!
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
        "Submits the part of a line the caller answers for; the parts below must be approved first. Sending it twice is one request. The department part of a territory plan is refused with RANGE_CHANGES_NOT_ACKNOWLEDGED until every pending product range change is named in acknowledgedRangeChanges. Refused with PLAN_UNRECONCILED while a line of the part has children and its amount differs from them plus the stored reserve."
        submitSalesPlanPart(anchorLineId: ID!, acknowledgedRangeChanges: [String!]): SalesPlanPart!
        "Retakes the composition of a territory plan draft on max(period start, today); refused once a part exists. When lines with amounts would leave, nothing changes and COMPOSITION_DROPS_LINES lists them (extensions dropped, total, confirmation); sending that confirmation back as confirmDrop accepts exactly that loss."
        refreshSalesPlanComposition(versionId: ID!, confirmDrop: String): SalesPlanVersion!
        "Submits the department package of every top line the caller owns."
        submitSalesPlanVersion(versionId: ID!, acknowledgedRangeChanges: [String!]): SalesPlanVersion!
        "Records that a listed product range change or territory transfer (changeUuid is its uuid) does not affect this plan; same scope as submitting a revision. A repeat keeps the first comment; RANGE_CHANGE_NOT_PENDING when the change is already answered."
        dismissSalesPlanRangeChange(planId: ID!, changeUuid: String!, comment: String!): Boolean!
        cancelSalesPlanDraft(versionId: ID!): SalesPlanVersion!
    }
`;
