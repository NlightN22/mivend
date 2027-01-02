// SDL fragment composed in admin.schema.ts.
export const partsSdl = `
    enum SalesPlanPartKind {
        company
        department
        head
        manager
        "The whole distribution plan as one part."
        distribution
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
        "Human number, <plan number>-<revision of the plan>-<ordinal, two digits or more>; null until the first submit."
        number: String
        versionId: ID!
        anchorLineId: ID!
        kind: SalesPlanPartKind!
        anchorSubjectId: String!
        anchorName: String
        "The KPI code of the anchor line."
        metric: String!
        "The anchor is a top line of the version, so the whole-plan submit sends this part."
        topLevel: Boolean!
        "How many times the part went up; 0 for a draft nobody submitted."
        revision: Int!
        status: SalesPlanPartStatus!
        submittedAt: DateTime
        decidedAt: DateTime
        "The approver's comment of a returned or rejected part."
        returnComment: String
        canSubmit: Boolean!
        "Why canSubmit is false: NOT_ANCHOR, NOT_OWNER, NOT_DRAFT, APPROVED, EMPTY, NO_TOTAL or CHILDREN_NOT_APPROVED."
        blockedReason: String
    }
`;
