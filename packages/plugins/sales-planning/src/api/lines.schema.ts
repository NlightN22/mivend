// SDL fragment composed in admin.schema.ts.
export const linesSdl = `
    "For a count KPI the amount fields hold numbers of units, not money, and nothing is allocated or summed."
    type SalesPlanLine {
        id: ID!
        parentLineId: ID
        kind: SalesPlanLineKind!
        subjectId: String!
        subjectName: String
        "Distribution lines only: the territory and the brand ERP id of the subject."
        territoryId: ID
        brandErpId: String
        metric: String!
        targetAmount: Money!
        proposalAmount: Money
        amount: Money!
        "Sum of the child lines; remainder = amount - allocated - reserve, negative when over allocated."
        allocated: Money!
        "The stored reserve kept back from the children; zero unless the planning model allows it."
        reserve: Money!
        remainder: Money!
        "True when the caller may allocate the line to its children (draft, additive measure, children exist)."
        canAllocate: Boolean!
        "True when the caller may change the amounts of the line: strictly below a line they own (the plan owner: the top line too)."
        editable: Boolean!
        "True when the caller may propose an amount on the line (own line or below)."
        proposable: Boolean!
        "True when the caller may create lines under it with replaceSalesPlanLinesUnder."
        canAddChildren: Boolean!
        "Count KPIs: the frozen members behind the line (planned coverage = amount / totalBase); null for other KPIs."
        totalBase: Int
    }
    "Gross profit fact: sale lines of the figure, those with a cost, and those whose cost is an estimate."
    type GrossProfitCoverage {
        linesTotal: Int!
        linesWithCost: Int!
        linesEstimated: Int!
    }

    type SalesPlanFactRow {
        lineId: ID!
        metric: String!
        plan: Money!
        fact: Money
        gap: Money
        "Territory plans, manager line: the assignee's turnover outside the territory members (whole turnover minus the members); null when unknown."
        outsideFact: Money
        "Why fact is null: unsupported filter, empty slice set, no fact source, no analytics right, mixed currencies, product range not counted, customers hidden, period not started, no customer set, fact request too large, analytics unavailable, sales basis only, other currency, no cost or manager level unavailable (gross profit)."
        unavailableReason: String
        "Primary territory plans, top-level rows: the earliest ISO date a product range took customers' products away from the territory while no revision covers it; the comparison with the plan before it is not like for like."
        rangeChangedOn: String
        "The figure is revenue of sale lines without VAT, services not counted."
        linesWithoutVat: Boolean!
        "Gross profit only: coverage of the figure by cost; null for other facts and when there are no sale lines."
        coverage: GrossProfitCoverage
        "Count KPIs: the month (YYYY-MM) fact is of, the latest started one; null for other KPIs."
        factMonth: String
        "Count KPIs: the partners the node held on the day counted in factMonth (the base the coverage is measured on)."
        factBase: Int
        "Count KPIs: one figure per started month of the plan, never added up; null for other KPIs."
        months: [SalesPlanFactMonth!]
        computedAt: DateTime!
    }

    type SalesPlanFactMonth {
        month: String!
        fact: Int
        base: Int
        unavailableReason: String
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
`;
