export const reportingGapsSdl = `
    input ReportingHierarchyGapListOptions {
        skip: Int
        take: Int
        "Matches the name or the ERP id of the inactive person."
        search: String
    }

    type ReportingHierarchyHead {
        erpId: String!
        name: String
    }

    type ReportingHierarchyGap {
        erpId: String!
        name: String
        isDeleted: Boolean!
        absenceReason: String
        subordinateCount: Int!
        "The active head who takes over the people below; null when there is none."
        nextHead: ReportingHierarchyHead
    }

    type ReportingHierarchyGapList {
        items: [ReportingHierarchyGap!]!
        totalItems: Int!
    }

    extend type Query {
        reportingHierarchyGaps(options: ReportingHierarchyGapListOptions): ReportingHierarchyGapList!
    }
`;
