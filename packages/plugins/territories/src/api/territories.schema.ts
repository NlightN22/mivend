import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoriesApiExtensions: DocumentNode = gql`
    "An entry of the sales channel directory; a territory takes one at creation and keeps it."
    type SalesChannel {
        id: ID!
        uuid: String!
        name: String!
        active: Boolean!
        territoryCount: Int!
    }

    type SalesChannelList {
        items: [SalesChannel!]!
        totalItems: Int!
    }

    input SalesChannelListOptions {
        take: Int
        skip: Int
        search: String
        "Only the channels a new territory may take."
        activeOnly: Boolean
    }

    "An ERP counterparty group, for the control picker."
    type CounterpartyGroup {
        erpId: String!
        name: String!
        "Names of the ancestor groups, root first, joined by a separator; empty for a root group."
        path: String!
        "Active counterparties of the group and all its subgroups."
        counterparties: Int!
    }

    "A group and channel the coverage control watches."
    type TerritoryControl {
        groupErpId: String!
        groupName: String!
        channelId: ID!
        channelName: String!
    }

    "Dates are calendar days YYYY-MM-DD; a record is valid from validFrom up to, not including, validTo."
    type Territory {
        id: ID!
        uuid: String!
        name: String!
        departmentErpId: String!
        channelId: ID!
        channelName: String!
        status: String!
        "primary or product; set at creation."
        type: String!
        headAdministratorId: ID!
        "Empty when the administrator no longer exists."
        headName: String!
        currentAssigneeId: ID
        currentAssigneeName: String
        currentPositionId: ID
        currentPositionName: String
        "The responsible position has no holder today."
        assigneeVacant: Boolean!
        currentMemberCount: Int!
        canEdit: Boolean!
    }

    type TerritoryList {
        items: [Territory!]!
        totalItems: Int!
    }

    type TerritoryMember {
        id: ID!
        "On derived rows the uuid of the partner member, shared by every counterparty of that partner; not a row identity."
        uuid: String!
        territoryId: ID!
        counterpartyId: ID!
        "The partner that holds the territory for this counterparty; the unit members are added, closed and moved by."
        partnerId: ID!
        counterpartyErpId: String!
        counterpartyName: String!
        validFrom: String!
        validTo: String
    }

    type TerritoryMemberList {
        items: [TerritoryMember!]!
        totalItems: Int!
    }

    type TerritoryAssigneeCandidate {
        id: ID!
        name: String!
    }

    type TerritoryFilterPeople {
        heads: [TerritoryAssigneeCandidate!]!
        assignees: [TerritoryAssigneeCandidate!]!
    }

    type TerritoryAssignee {
        id: ID!
        uuid: String!
        territoryId: ID!
        "Empty when a person is assigned directly, without a position."
        positionId: ID
        positionName: String
        "Empty when the position is vacant."
        administratorId: ID
        administratorName: String
        vacant: Boolean!
        validFrom: String!
        validTo: String
    }

    "A controlled partner with no current primary territory in the channel."
    type UnassignedPartner {
        id: ID!
        uuid: String!
        number: String!
        name: String!
        "Active counterparties of the partner in the watched groups of the channel."
        counterpartiesCount: Int!
        channelId: ID!
        channelName: String!
        "Days since the partner was last in a territory of the channel, or was created."
        daysWithout: Int!
    }

    "One card of the coverage view: active partners with an active counterparty in a watched group (subgroups included), in a channel."
    type TerritoryCoverageCard {
        groupErpId: String!
        groupName: String!
        channelId: ID!
        channelName: String!
        total: Int!
        withTerritory: Int!
        withoutTerritory: Int!
    }

    input UnassignedPartnerFilterParameter {
        name: StringOperators
        counterpartiesCount: NumberOperators
        daysWithout: NumberOperators
        _and: [UnassignedPartnerFilterParameter!]
        _or: [UnassignedPartnerFilterParameter!]
    }

    input UnassignedPartnerSortParameter {
        name: SortOrder
        counterpartiesCount: SortOrder
        daysWithout: SortOrder
    }

    input UnassignedPartnerListOptions {
        take: Int
        skip: Int
        search: String
        filter: UnassignedPartnerFilterParameter
        sort: UnassignedPartnerSortParameter
    }

    type UnassignedPartnerList {
        items: [UnassignedPartner!]!
        totalItems: Int!
    }

    input TerritoryFilterParameter {
        name: StringOperators
        departmentErpId: StringOperators
        channelId: StringOperators
        status: StringOperators
        type: StringOperators
        assigneeId: StringOperators
        headId: StringOperators
        channelName: StringOperators
        createdAt: DateOperators
        _and: [TerritoryFilterParameter!]
        _or: [TerritoryFilterParameter!]
    }

    input TerritorySortParameter {
        name: SortOrder
        channelName: SortOrder
        status: SortOrder
        createdAt: SortOrder
    }

    input TerritoryListOptions {
        take: Int
        skip: Int
        search: String
        filter: TerritoryFilterParameter
        sort: TerritorySortParameter
    }

    input TerritoryMemberListOptions {
        take: Int
        skip: Int
        "Members valid on this day; without it the current ones."
        asOf: String
        includeClosed: Boolean
        "Substring of the counterparty name, ERP id or tax number."
        search: String
    }

    "The standard counterparty list conditions, applied on top of the caller's visibility; the partners of the matching customers are filled."
    input TerritoryFillCriteriaInput {
        search: String
        readiness: String
        "Only customers of the caller and the subordinates at any depth"
        myTeam: Boolean
        filter: CounterpartyFilterParameter
    }

    type TerritoryFillPreviewItem {
        id: ID!
        "The partner number."
        number: String!
        name: String!
        "Already in a territory of the channel: skipped on confirm."
        takenInChannel: Boolean!
        "Another product territory holds products of this territory's range for it: skipped on confirm."
        productConflict: Boolean!
    }

    type TerritoryFillConflict {
        id: ID!
        name: String!
        "One of the territories that hold the overlapping products."
        otherTerritoryName: String!
        otherTerritories: Int!
        products: Int!
    }

    type TerritoryFillPreview {
        "The day the members would start."
        effectiveDate: String!
        totalMatching: Int!
        addableCount: Int!
        "The most one confirm adds; a larger set is filled by repeating the preview and the confirm."
        fillCeiling: Int!
        takenCount: Int!
        "Matches a product territory cannot take because of a product overlap."
        conflictCount: Int!
        "The first of them by name, as many as the preview page."
        conflicts: [TerritoryFillConflict!]!
        items: [TerritoryFillPreviewItem!]!
    }

    input CreateTerritoryInput {
        name: String!
        departmentErpId: String!
        "An active channel of the directory; it cannot be changed afterwards."
        channelId: ID!
        "Defaults to the creator."
        headAdministratorId: ID
        assigneeAdministratorId: ID
        "primary (default) or product; it cannot be changed afterwards."
        type: String
    }

    "An active territory saved without a head or without a responsible person (data quality, read only)."
    type TerritoryDefect {
        id: ID!
        uuid: String!
        name: String!
        departmentErpId: String!
        channelName: String!
        headMissing: Boolean!
        responsibleMissing: Boolean!
    }

    type TerritoryDefectList {
        items: [TerritoryDefect!]!
        totalItems: Int!
    }

    extend type Query {
        "Active territories with no head or no current responsible person inside the caller's territory scope (ReadTerritories), at most 50 per page."
        territoriesWithoutHeadOrResponsible(take: Int, skip: Int): TerritoryDefectList!
        salesChannels(options: SalesChannelListOptions): SalesChannelList!
        territoryControls: [TerritoryControl!]!
        counterpartyGroups(search: String, take: Int): [CounterpartyGroup!]!
        territories(options: TerritoryListOptions): TerritoryList!
        territory(id: ID!): Territory
        "Heads and current assignees of the territories the caller sees, for the list filters (ReadTerritories)."
        territoryFilterPeople: TerritoryFilterPeople!
        territoryMembers(
            territoryId: ID!
            options: TerritoryMemberListOptions
        ): TerritoryMemberList!
        territoryAssignees(territoryId: ID!): [TerritoryAssignee!]!
        "Administrators of the reporting team (the caller and everybody below) who may be the assignee of a territory (EditTerritories)."
        territoryAssigneeCandidates: [TerritoryAssigneeCandidate!]!
        "Who may head a territory: the caller and everybody below in the reporting hierarchy (EditTerritories)."
        territoryHeadCandidates: [TerritoryAssigneeCandidate!]!
        "Journal entries of the territory, its members and its assignees (ReadChangeJournal), newest first."
        territoryJournal(
            territoryId: ID!
            filter: ChangeJournalFilter
            skip: Int
            take: Int
        ): ChangeJournalPage!
        previewTerritoryFill(
            territoryId: ID!
            criteria: TerritoryFillCriteriaInput
            take: Int
            skip: Int
        ): TerritoryFillPreview!
        territoryCoverage: [TerritoryCoverageCard!]!
        "Active partners with no current territory in the channel whose owner is in the caller's team."
        partnersWithoutTerritory(
            channelId: ID!
            options: UnassignedPartnerListOptions
        ): UnassignedPartnerList!
    }

    extend type Mutation {
        createSalesChannel(name: String!): SalesChannel!
        renameSalesChannel(id: ID!, name: String!): SalesChannel!
        setSalesChannelActive(id: ID!, active: Boolean!): SalesChannel!
        "Watch or stop watching a group in a channel; repeating it changes nothing."
        setTerritoryControl(groupErpId: String!, channelId: ID!, controlled: Boolean!): Boolean!
        createTerritory(input: CreateTerritoryInput!): Territory!
        "A primary member starts today, a product member at the start of the next plan period; partners of the caller's partner scope only."
        addTerritoryPartners(territoryId: ID!, partnerIds: [ID!]!): [PartnerTerritoryMember!]!
        "Adds the previewed addable partners, at most fillCeiling by id; refused when their number changed since."
        fillTerritoryFromFilters(
            territoryId: ID!
            criteria: TerritoryFillCriteriaInput
            expectedCount: Int!
        ): Int!
        "A partner with no active customer leaves a primary territory today; a product member ends at the next plan period."
        closeTerritoryPartners(territoryId: ID!, partnerIds: [ID!]!): [PartnerTerritoryMember!]!
        "The name is an optional field: it can be fixed at any time, plans already approved keep the name they froze."
        renameTerritory(territoryId: ID!, name: String!): Territory!
        "Closes a territory with no customers, range rules or transfers in progress; it stays in history."
        closeTerritory(territoryId: ID!): Territory!
        "Deletes a territory nothing was ever recorded under (customers, range, transfers, violations, plans)."
        deleteTerritory(territoryId: ID!): Boolean!
        setTerritoryHead(territoryId: ID!, administratorId: ID!): Territory!
        "The person becomes responsible from today, through the position the person holds if there is one."
        setTerritoryAssignee(territoryId: ID!, administratorId: ID!): TerritoryAssignee!
    }
`;
