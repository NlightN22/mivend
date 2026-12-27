import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnersApiExtensions: DocumentNode = gql`
    "The commercial relationship a manager works with; legal requisites stay on its counterparties."
    type Partner {
        id: ID!
        uuid: String!
        "Numeric reference for people; never an identifier."
        number: String!
        name: String!
        responsibleAdministratorId: ID
        "Empty when the administrator no longer exists."
        responsibleName: String
        "active or inactive."
        status: String!
        "Why staff must review the partner, for example oversized; empty when there is nothing to review."
        reviewReason: String
        reviewedAt: DateTime
        reviewedById: ID
        "Explicit total limit of the partner (not a sum of its counterparties' limits); needs ReadCounterpartyCredit; empty when not set. Changed only through an approved request."
        creditLimitAmount: String
        "Explicit payment term cap in days; needs ReadCounterpartyCredit; empty when not set."
        creditTermDays: Int
        "Selling price type held on the partner (mivend only, never sent to the ERP); empty when the ERP counterparty type or the wholesale fallback applies."
        priceTypeId: ID
        "Counterparties linked today."
        counterpartyCount: Int!
        createdAt: DateTime!
        "The caller sees this partner only through counterparties it sees: partner-wide figures are withheld."
        limitedView: Boolean!
        "Currency of creditUsedMinor and turnover12mMinor (the channel default); other currencies are never added."
        ledgerCurrency: String!
        "Sum of the positive ledger balances of the partner's visible open counterparties; null without ledger data, without ReadCounterpartyCredit or in the limited view."
        creditUsedMinor: Money
        "Net turnover of the last 12 months over the same counterparties; same masking as creditUsedMinor."
        turnover12mMinor: Money
        "Territories the partner is a member of now; empty without ReadTerritories or in the limited view."
        territories: [PartnerListTerritory!]!
    }

    type PartnerListTerritory {
        id: ID!
        name: String!
    }

    type PartnerPerson {
        id: ID!
        name: String!
    }

    type PartnerList {
        items: [Partner!]!
        totalItems: Int!
    }

    "A counterparty of a partner, shown by reference: its requisites are read from the counterparty."
    type PartnerCounterparty {
        counterpartyId: ID!
        erpId: String!
        name: String!
        inn: String
        kpp: String
        "False when the ERP closed the counterparty."
        isActive: Boolean!
        "Calendar day YYYY-MM-DD the counterparty joined the partner."
        validFrom: String!
        "Active contracts of this counterparty."
        contractCount: Int!
    }

    type PartnerCounterpartyList {
        items: [PartnerCounterparty!]!
        totalItems: Int!
        "Active contracts of all counterparties of the partner the caller sees, not only this page."
        contractCount: Int!
    }

    input PartnerListOptions {
        take: Int
        skip: Int
        filter: PartnerFilterParameter
        sort: PartnerSortParameter
    }

    input PartnerFilterParameter {
        number: StringOperators
        name: StringOperators
        status: StringOperators
        reviewReason: StringOperators
        "Computed relationship state; a partner without one matches isNull"
        lifecycleState: StringOperators
        responsibleId: StringOperators
        inn: StringOperators
        "contains by name, inGroup/notInGroup by the group of an open counterparty the caller sees (a group means its subtree)"
        counterpartyName: GroupStringOperators
        createdAt: DateOperators
        "The explicit limit of the partner itself (a partner field, not a sum over counterparties), whole currency units; needs ReadCounterpartyCredit"
        creditLimitAmount: NumberOperators
        "Minor units of ledgerCurrency; needs ReadCounterpartyCredit"
        creditUsedMinor: NumberOperators
        "Minor units of ledgerCurrency; needs ReadCounterpartyCredit"
        turnover12mMinor: NumberOperators
        "in/notIn the ids of territories the partner is a member of now, of any kind (a partner may have several); needs ReadTerritories"
        territoryId: StringOperators
        _and: [PartnerFilterParameter!]
        _or: [PartnerFilterParameter!]
    }

    input PartnerSortParameter {
        number: SortOrder
        name: SortOrder
        status: SortOrder
        createdAt: SortOrder
        creditLimitAmount: SortOrder
        creditUsedMinor: SortOrder
        turnover12mMinor: SortOrder
    }

    input PartnerInput {
        name: String!
        status: String
    }

    input PartnerCreateInput {
        "The partner starts with this counterparty; it must not belong to another partner."
        counterpartyId: ID!
        "Defaults to the counterparty name."
        name: String
        "The account owner from today; required by createPartner, the sync paths set it themselves."
        responsibleAdministratorId: ID
        status: String
        "Existing sites to link at creation, in the same transaction; sites of the counterparty are linked anyway."
        siteIds: [ID!]
    }

    "Warn control: one valid tax id under several partners; staff may merge them, nothing is merged automatically."
    type PartnerTaxIdOverlap {
        "Normalized: digits only, 10 or 12 of them, not one repeated digit."
        taxId: String!
        partnerCount: Int!
        counterpartyCount: Int!
        "At most the first 10 partners, in the caller's scope."
        partners: [PartnerTaxIdOverlapPartner!]!
    }

    type PartnerTaxIdOverlapPartner {
        id: ID!
        number: String!
        name: String!
    }

    type PartnerTaxIdOverlapList {
        items: [PartnerTaxIdOverlap!]!
        totalItems: Int!
    }

    type PartnerPopulationBucket {
        label: String!
        count: Int!
    }

    type PartnerPopulationFlagCount {
        "head-missing, head-other-tax-id, same-tax-id-other-registration or oversized; informational, every component is written."
        flag: String!
        count: Int!
    }

    type PartnerPopulationSample {
        "Smallest counterparty id of the component; not a partner id."
        partnerKey: ID!
        partnerName: String!
        flag: String!
        counterpartyId: ID
        size: Int!
    }

    type PartnerPopulationSampleList {
        items: [PartnerPopulationSample!]!
        totalItems: Int!
    }

    type PartnerPopulationLargest {
        partnerKey: ID!
        name: String!
        size: Int!
        status: String!
        responsibleManagerId: String
        reasons: [String!]!
    }

    type PartnerPopulationLargestList {
        items: [PartnerPopulationLargest!]!
        totalItems: Int!
    }

    "A counterparty of the group subtree skipped because it has no valid tax id."
    type PartnerPopulationNoTaxId {
        counterpartyId: Int!
        erpId: String!
        name: String!
    }

    "Dry run of forming partners from counterparties; writes nothing. Reasons are informational, only oversized components are flagged for staff review."
    type PartnerPopulationPreview {
        "Unlinked counterparties of the group subtree with a valid tax id: the input."
        counterparties: Int!
        "Linked counterparties of the group subtree."
        alreadyLinked: Int!
        "Informational: unlinked counterparties of the subtree without a valid tax id, never turned into partners."
        withoutValidTaxId: Int!
        "Bounded sample of them."
        withoutValidTaxIdSamples: [PartnerPopulationNoTaxId!]!
        "All components; apply's confirmPartners must equal this figure."
        partnersToCreate: Int!
        "Components above the structure cap (1000 counterparties) that apply skips."
        tooLarge: Int!
        "partnersToCreate minus tooLarge: the partners apply will actually write."
        writable: Int!
        singles: Int!
        sizeBuckets: [PartnerPopulationBucket!]!
        reasonCounts: [PartnerPopulationFlagCount!]!
        samples: PartnerPopulationSampleList!
        largest: PartnerPopulationLargestList!
    }

    "A counterparty offered when a partner is created by hand."
    type PartnerCandidate {
        counterpartyId: ID!
        erpId: String!
        name: String!
        inn: String
        "EMPTY, WRONG_LENGTH or REPEATED_DIGIT; null when the tax id is valid."
        taxIdDefect: String
        "The counterparty already belongs to a partner."
        linked: Boolean!
        "That partner, when the caller may see it."
        partnerId: ID
        partnerNumber: String
        partnerName: String
    }

    extend type Query {
        "Counterparties of the caller's scope by name or tax id, or one by id, at most 20, with the partner that holds them."
        partnerCandidates(search: String, counterpartyId: ID): [PartnerCandidate!]!
        "Whole-company scope only (EditPartners). groupErpId is the counterparty group; its subgroups are included."
        partnerPopulationPreview(
            groupErpId: String!
            sizeLimit: Int
            take: Int
            skip: Int
        ): PartnerPopulationPreview!
        partners(options: PartnerListOptions): PartnerList!
        partner(id: ID!): Partner
        "Tax ids shared by counterparties of different partners, within the caller's visibility; take is capped at 50."
        partnerTaxIdOverlaps(take: Int, skip: Int): PartnerTaxIdOverlapList!
        "Whom the caller may name responsible: themselves and the reporting subtree (EditPartners)."
        partnerResponsibleCandidates: [PartnerPerson!]!
        "Open counterparties of the partner; search matches the short name, legal name or tax id."
        partnerCounterparties(
            partnerId: ID!
            take: Int
            skip: Int
            search: String
            "Only counterparties active in the ERP, for pickers that start an order."
            activeOnly: Boolean
        ): PartnerCounterpartyList!
    }

    extend type Mutation {
        createPartner(input: PartnerCreateInput!): Partner!
        updatePartner(id: ID!, input: PartnerInput!): Partner!
        "Sets or clears (null) the partner's selling price type; a reason is required and the change is logged."
        setPartnerPriceType(partnerId: ID!, priceTypeId: ID, reason: String!): Partner!
        linkPartnerCounterparty(partnerId: ID!, counterpartyId: ID!): Partner!
        unlinkPartnerCounterparty(partnerId: ID!, counterpartyId: ID!): Partner!
    }
`;
