export const teamDirectorySdl = `
    enum TeamDirectoryStatus {
        active
        inactive
        unassigned
    }

    input TeamDirectoryFilter {
        "The empty string stands for members without a department, branch or role."
        departmentIds: [String!]
        excludeDepartmentIds: [String!]
        branchIds: [String!]
        excludeBranchIds: [String!]
        roleCodes: [String!]
        excludeRoleCodes: [String!]
        statuses: [TeamDirectoryStatus!]
        excludeStatuses: [TeamDirectoryStatus!]
    }

    input TeamDirectoryListOptions {
        skip: Int
        take: Int
        search: String
        filter: TeamDirectoryFilter
    }

    type TeamDirectoryMember {
        id: ID!
        erpId: String
        firstName: String
        lastName: String
        active: Boolean!
        roleCodes: [String!]!
        departmentId: String
        departmentName: String
        branchId: String
        positionId: String
        position: String
    }

    type TeamDirectoryMemberList {
        items: [TeamDirectoryMember!]!
        totalItems: Int!
    }

    extend type Query {
        teamDirectory(options: TeamDirectoryListOptions): TeamDirectoryMemberList!
    }
`;
