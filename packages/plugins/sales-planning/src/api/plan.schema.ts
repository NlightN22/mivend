// SDL fragment composed in admin.schema.ts.
export const planSdl = `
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
        company
        "A territory and a brand of a distribution plan; subjectId is <territory id>:<brand ERP id>."
        distribution
        department
        head
        manager
        partner
    }

    "Amounts are minor units of the plan currency."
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
        "Null for a company plan (financial model) or a distribution plan: their lines name companies, or territories and brands."
        departmentErpId: String
        departmentName: String
        "The owner is shown to readers of the whole plan only; null for a person who sees a part of it."
        ownerAdministratorId: String
        ownerName: String
        parentPlanId: ID
        "The planning model the plan is built on; the name and the grain shown in the card header."
        modelId: ID
        modelName: String
        modelKindCode: String
        modelGranularity: String
        "The composition policy the plan froze at creation (FIXED, DYNAMIC, HYBRID); the model's current one for a plan made before it was stored."
        compositionPolicy: String
        "Set for a plan of one territory; the department is then the territory department."
        territoryId: ID
        territoryName: String
        territoryChannelName: String
        "Codes the client translates: NO_ASSIGNEE (no manager line was created), ASSIGNEE_WITHOUT_ERP_ID, HEAD_WITHOUT_ERP_ID (the territory head has no ERP id)."
        warnings: [String!]!
        effectiveVersionId: ID
        latestVersion: SalesPlanVersion!
        "True when the caller may edit lines or submit a version of this plan."
        canEdit: Boolean!
        "True when the caller may change lines of this draft, each line says which (editable, proposable, canAddChildren)."
        canEditLines: Boolean!
        "True when the caller may start a new revision: the whole plan is theirs and no revision is open."
        canRevise: Boolean!
        createdAt: DateTime!
    }

    type SalesPlanList {
        items: [SalesPlan!]!
        totalItems: Int!
    }

    "Plan against fact of one line and metric; amount is null when the service has no figure (never zero)."
    type SalesPlanCreatableDepartment {
        erpId: String!
        name: String!
        planExists: Boolean!
        "Set only when the caller may see that plan."
        existingPlanId: ID
    }

    "One line of changeSalesPlanLinesUnder. lineId set: edit that line (kind and subject stay). lineId omitted: create it; a new line carries no proposal."
    input CreateSalesPlanInput {
        periodStart: DateTime!
        periodEnd: DateTime!
        "Optional: the caller's own department; a department head may name only departments of the own subtree."
        departmentErpId: String
        "Only the company-wide scope may name another owner; everyone else owns what they create."
        ownerAdministratorId: String
        parentPlanId: ID
        "An active planning model of the territory, financial or distribution kind; omitted, the system territory model. A financial model makes a company plan, a distribution model a distribution plan (company-wide scope only, exactly one calendar month, no department, territory or parent)."
        modelId: ID
        "Plan of one territory: the department, the manager line and the partner lines come from it (composition on the period start, frozen in the plan)."
        territoryId: ID
        basis: SalesPlanBasis!
        "The KPIs the plan is measured by; their definitions and slice members for the plan period are frozen into the plan."
        kpiCodes: [String!]!
        "Company plans only: the company lines written with the plan (one per company and KPI)."
        companyLines: [SalesPlanCompanyLineInput!]
        "Distribution plans only: the lines written with the plan (one per territory, brand and KPI)."
        distributionLines: [SalesPlanDistributionLineInput!]
    }

    "A company (organization ERP id from salesPlanSubjectOptions kind company), a frozen KPI and the amount in minor units; the target equals the amount."
    input SalesPlanCompanyLineInput {
        companyErpId: String!
        metric: String!
        amount: Money!
    }

    "A primary active territory, a brand (manufacturer ERP id) and the planned number of partners that buy the brand there in the month; the KPI is a count KPI of partners without slice sets."
    input SalesPlanDistributionLineInput {
        territoryId: ID!
        brandErpId: String!
        metric: String!
        count: Int!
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
        departmentManagerId: StringOperators
        territoryId: IDOperators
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
`;
