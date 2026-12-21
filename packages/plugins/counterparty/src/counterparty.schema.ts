import gql from 'graphql-tag';

import { tradingPointFields } from './trading-point.schema';

// Exported so tests can assert on the real SDL against fields written to the entity/DB.
export const adminApiSchema = gql`
    ${tradingPointFields}

    # implements Node/PaginatedList: the Dashboard list hook cannot bind items/totalItems without them (#133).
    "The current partner of a counterparty; id, number and name are null when the partner is outside the caller's partner scope."
    type CounterpartyPartnerRef {
        id: ID
        number: String
        name: String
    }

    type CounterpartyInnTwin {
        id: ID!
        shortName: String!
        hasPortalAccess: Boolean!
    }

    type CounterpartyContractPaymentTerm {
        days: Int
        contractNumber: String
        contractName: String
        otherContractsDiffer: Boolean!
    }

    type Counterparty implements Node {
        id: ID!
        erpId: String!
        legalName: String!
        shortName: String!
        inn: String
        "Null for a caller without ReadCounterpartyCredit — see CounterpartyCreditResolver"
        creditLimit: Int
        "Null for a caller without ReadCounterpartyCredit — see CounterpartyCreditResolver"
        creditBalance: Int
        paymentDelayDays: Int!
        "Latest placed order of this counterparty, whoever may see the order; null when never ordered"
        lastOrderAt: DateTime
        "Null when the viewer may not see this price type — see CounterpartyPriceTypeResolver"
        priceType: String
        isActive: Boolean!
        assignedManagerId: String
        "ERP id of the main contract, null when the ERP marked none"
        mainContractId: String
        "Raw ERP manager id (the ERP) — fallback display when assignedManagerId hasn't resolved yet, see issue #133."
        managerErpId: String
        "The linked Customer's id, if any (read-only; the write path is issue #120's activation mutation)."
        linkedCustomerId: ID
        "ok | missing | duplicate (another active counterparty has the same normalized inn) — issue #225"
        innStatus: String!
        "Active counterparties with the same normalized inn that the caller may see (at most 20)"
        innTwins: [CounterpartyInnTwin!]!
        "Payment delay of the main contract; null when the counterparty is hidden"
        contractPaymentTerm: CounterpartyContractPaymentTerm
        "ready | missing-data | no-partner | inn-duplicate | erp-inactive | activated, the same rule the activation executor applies"
        portalReadiness: String!
        "Null when the counterparty has no current partner or is hidden from the viewer"
        currentPartner: CounterpartyPartnerRef
        "none | invited | verified | active, the state of the portal account (#375); null when the counterparty is hidden from the viewer"
        portalState: String
        "An active customer contract has no scan file (#405); false when the counterparty is hidden from the viewer"
        hasUnscannedActiveContract: Boolean!
        departmentId: String
        branchId: String
        creditTermOverrideExtraDays: Int
        "Free-text group/segment label from the ERP — display and filtering only."
        erpGroupLabel: String
        "Юридический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1."
        legalAddress: String
        "Фактический адрес контрагента (the ERP) — display/completeness only, see issue #120 Decision 1."
        factualAddress: String
        "Телефон контрагента (the ERP) — required with officialEmail before #120's portal-access activation."
        phone: String
        "Служебный адрес электронной почты контрагента (the ERP) — the real login-eligible email, see issue #120."
        officialEmail: String
        tradingPoints: [TradingPoint!]!
        "Additional managers beyond the Owner (assignedManagerId) — see CounterpartyTeamMember."
        teamMembers: [CounterpartyTeamMember!]!
        "Customers linked to this Counterparty via customFields.counterpartyId, active or deactivated — issue #120."
        portalUsers: [Customer!]!
    }

    "activate | deactivate — one entry in a bulk portal-access batch (issue #120)."
    input CounterpartyPortalAccessChangeInput {
        counterpartyId: ID!
        action: String!
    }

    type CounterpartyPortalAccessChangeResult {
        counterpartyId: ID!
        success: Boolean!
        error: String
        customerId: ID
    }

    "backup | observer | accounting-contact — a small fixed technical RBAC role set, not ERP-sourced business data"
    type CounterpartyTeamMember {
        id: ID!
        counterpartyId: String!
        administratorId: String!
        role: String!
        phone: String
        createdAt: DateTime!
    }

    extend type Customer {
        counterparty: Counterparty
        preferredTradingPoint: TradingPoint
        "False once portal access was deactivated (the customer is soft-deleted)"
        active: Boolean!
    }

    type CounterpartyList implements PaginatedList {
        items: [Counterparty!]!
        totalItems: Int!
    }

    "String operators plus the customer-group pair: inGroup and notInGroup take group labels."
    input GroupStringOperators {
        eq: String
        notEq: String
        contains: String
        notContains: String
        in: [String!]
        notIn: [String!]
        regex: String
        isNull: Boolean
        inGroup: [String!]
        notInGroup: [String!]
    }

    input CounterpartyListOptions {
        take: Int
        skip: Int
        search: String
        "Exact ids, at most 200; narrows inside the caller's visibility scope (batch lookup for references)"
        ids: [ID!]
        "Exact ERP ids; narrows inside the caller's visibility scope (batch lookup for references)"
        erpIds: [String!]
        "active | inactive"
        status: String
        managerId: ID
        "Substring match (case-insensitive) against Counterparty.managerErpId OR the ERP-reported administrator name (access-control's erp_user.fullName) — the raw ERP-side manager assignment, independent of whether it has resolved to an Administrator yet"
        managerErpId: String
        branchId: String
        "When true, overrides branchId and filters to counterparties with no branch"
        branchUnassigned: Boolean
        "Exact match against Counterparty.erpGroupLabel"
        groupLabel: String
        "When true, overrides managerId and filters to counterparties with no assigned manager"
        unassignedOnly: Boolean
        "When true, only counterparties assigned to the caller or a subordinate at any depth (#467)"
        myTeam: Boolean
        "missing | duplicate — counterparties that cannot be bound to the portal until fixed in the ERP (#225)"
        innStatus: String
        "ready | missing-data | no-partner | inn-duplicate | erp-inactive | activated — whether portal access can be switched on"
        readiness: String
        "Filter builder conditions; fixed field whitelist, no regex, applied on top of the visibility scope"
        filter: CounterpartyFilterParameter
        sort: CounterpartySortParameter
    }

    input CounterpartyFilterParameter {
        shortName: GroupStringOperators
        inn: StringOperators
        phone: StringOperators
        officialEmail: StringOperators
        managerErpId: StringOperators
        branchId: StringOperators
        erpGroupLabel: StringOperators
        "ok | missing | duplicate, the same value as Counterparty.innStatus"
        innStatus: StringOperators
        "ready | missing-data | no-partner | inn-duplicate | erp-inactive | activated, the same value as Counterparty.portalReadiness"
        readiness: StringOperators
        "none | invited | verified | active, the same value as Counterparty.portalState"
        portalState: StringOperators
        "Has a current partner: an open link to a partner that is not retired"
        hasPartner: BooleanOperators
        "Needs ReadCounterpartyCredit"
        creditLimit: NumberOperators
        "Needs ReadCounterpartyCredit"
        creditBalance: NumberOperators
        "Latest placed order of the counterparty, whoever may see the order; isNull means never ordered"
        lastOrderAt: DateOperators
        isActive: BooleanOperators
        "An active customer contract of the counterparty has no scan file (#405)"
        hasUnscannedActiveContract: BooleanOperators
        _and: [CounterpartyFilterParameter!]
    }

    "Only real Counterparty columns a human would actually want to order by — never a UUID/id-shaped one (branchId), and never a derived/joined display value (the Manager column shows an ERP-resolved name, not managerErpId itself) — see manager-table-standard skill's sorting follow-up, issue #138."
    input CounterpartySortParameter {
        shortName: SortOrder
        inn: SortOrder
        managerErpId: SortOrder
        phone: SortOrder
        officialEmail: SortOrder
        "Needs ReadCounterpartyCredit"
        creditLimit: SortOrder
        "Needs ReadCounterpartyCredit"
        creditBalance: SortOrder
        "Never-ordered counterparties come last in either direction"
        lastOrderAt: SortOrder
        "Orders none, invited, verified, active"
        portalState: SortOrder
    }

    type CounterpartySummary {
        totalCount: Int!
        activeCount: Int!
        "Null for a caller without ReadCounterpartyCredit — see CounterpartyResolver.counterpartySummary"
        totalCreditBalance: Int
        "Null for a caller without ReadCounterpartyCredit — see CounterpartyResolver.counterpartySummary"
        highUsageCount: Int
    }

    type CounterpartyManagerOption {
        erpId: String!
        name: String!
    }

    type TradingPointSuggestion {
        id: ID!
        name: String!
    }

    extend type Query {
        "Payment term extension requests of a counterparty the caller can see, newest first"
        creditTermExtensionRequests(counterpartyErpId: String!): [CreditTermExtensionRequest!]!
        "Payment term extension requests of every counterparty the caller can see; filter builder conditions and a fixed sort whitelist"
        creditTermExtensionRequestList(
            options: CreditTermExtensionListOptions
        ): CreditTermExtensionRequestList!
        suggestAddress(query: String!): [String!]!
        "The managers (ERP id and name) of the counterparties the caller may list, for the manager filter"
        counterpartyManagerOptions: [CounterpartyManagerOption!]!
        "Typeahead for the list filter: shortName | inn values among the counterparties the caller may list"
        counterpartyFilterSuggestions(
            field: String!
            prefix: String!
            limit: Int
            group: Boolean
        ): [String!]!
        "Typeahead for trading point list filters: id and name among points of counterparties the caller may list"
        tradingPointFilterSuggestions(prefix: String!, limit: Int): [TradingPointSuggestion!]!
        counterparties(options: CounterpartyListOptions): CounterpartyList!
        counterparty(id: ID!): Counterparty
        counterpartySummary: CounterpartySummary!
        unassignedCounterpartyCount: Int!
        highUsageCounterparties(limit: Int!): [Counterparty!]!
        tradingPoint(id: ID!): TradingPoint
        pendingTradingPointChanges: [TradingPointChange!]!
    }

    extend type Mutation {
        "Manual branch pick that the automatic department rule never overwrites; null clears it."
        setCounterpartyBranchOverride(counterpartyId: ID!, branchId: String): Boolean!

        upsertCounterparty(
            erpId: String!
            legalName: String!
            shortName: String!
            inn: String
            creditLimit: Int!
            creditBalance: Int!
            paymentDelayDays: Int!
            priceType: String!
            isActive: Boolean!
            departmentId: String
            erpGroupLabel: String
        ): Counterparty!

        assignCustomerToCounterparty(customerId: ID!, erpId: String!, role: String!): Boolean!

        # Department-head only within their own department, portal-admin unrestricted — see
        # CustomPermission.ReassignCounterpartyManager.
        reassignCounterpartyManager(counterpartyId: ID!, administratorId: ID!): Counterparty!

        # Add/remove additional team members beyond the Owner — see CustomPermission.ManageCounterpartyTeam.
        addCounterpartyTeamMember(
            counterpartyId: ID!
            administratorId: ID!
            role: String!
            phone: String
        ): CounterpartyTeamMember!
        removeCounterpartyTeamMember(counterpartyId: ID!, administratorId: ID!): Boolean!

        # Issue #120 Decision 7: creates a Customer without a password (AccountRegistrationEvent
        # fires instead), linked via customFields.counterpartyId. Requires Counterparty.phone AND
        # .officialEmail to already be set (ERP-sourced, see #131) and isActive=true.
        activateCounterpartyPortalAccess(counterpartyId: ID!): Customer!
        # Native Customer soft-delete — same primitive as issue #119's Administrator deactivation.
        deactivateCounterpartyPortalAccess(customerId: ID!): Customer!
        # Bulk-activation table's single batch mutation (issue #120) — one item per row, reported
        # independently so one bad row never blocks the rest of the batch.
        applyCounterpartyPortalAccessChanges(
            changes: [CounterpartyPortalAccessChangeInput!]!
        ): [CounterpartyPortalAccessChangeResult!]!

        upsertTradingPoint(
            erpId: String!
            counterpartyErpId: String!
            name: String!
            address: String!
            latitude: Float
            longitude: Float
            workingHours: String
            isActive: Boolean!
        ): TradingPoint!

        updateTradingPointComment(tradingPointId: ID!, comment: String): TradingPoint!
        setPreferredTradingPoint(tradingPointId: ID!): Boolean!

        # Staff patch mutations — gated on "can see this counterparty" rather than
        # Permission.UpdateCustomer; see TradingPointAdminResolver.
        updateTradingPointDetails(id: ID!, input: TradingPointDetailsInput!): TradingPoint!
        setTradingPointActive(id: ID!, isActive: Boolean!): TradingPoint!
        acceptTradingPointChange(id: ID!): TradingPointChange!
        rejectTradingPointChange(id: ID!, comment: String): TradingPointChange!

        requestCreditTermExtension(input: CreditTermRequestInput!): CreditTermExtensionRequest!
    }

    type CreditTermExtensionRequest {
        id: ID!
        number: String!
        status: String!
        counterpartyErpId: String!
        counterpartyName: String
        currentTermDays: Int!
        requestedExtraDays: Int!
        requestedAmount: Int
        justification: String!
        statusReason: String
        createdAt: DateTime!
        decidedAt: DateTime
    }

    type CreditTermExtensionRequestList {
        items: [CreditTermExtensionRequest!]!
        totalItems: Int!
    }

    input CreditTermExtensionListOptions {
        take: Int
        skip: Int
        filter: CreditTermExtensionFilterParameter
        sort: CreditTermExtensionSortParameter
    }

    input CreditTermExtensionFilterParameter {
        number: StringOperators
        "submitted | approved | rejected | returned | cancelled"
        status: StringOperators
        counterpartyErpId: StringOperators
        counterpartyName: StringOperators
        initiatorErpId: StringOperators
        requestedExtraDays: NumberOperators
        createdAt: DateOperators
        decidedAt: DateOperators
        _and: [CreditTermExtensionFilterParameter!]
    }

    input CreditTermExtensionSortParameter {
        number: SortOrder
        status: SortOrder
        counterpartyName: SortOrder
        requestedExtraDays: SortOrder
        createdAt: SortOrder
        decidedAt: SortOrder
    }

    input CreditTermRequestInput {
        counterpartyErpId: String!
        requestedExtraDays: Int!
        requestedAmount: Int
        justification: String!
    }

    input ContactPersonInput {
        name: String!
        phone: String
        email: String
        isPrimary: Boolean
    }

    input TradingPointDetailsInput {
        name: String
        address: String
        workingHours: String
        deliveryComment: String
        servicingBranchId: String
        latitude: Float
        longitude: Float
        contacts: [ContactPersonInput!]
    }
`;
