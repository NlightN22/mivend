import gql from 'graphql-tag';

export const discountRegistrySchema = gql`
    # Read-model/projection row for the /discounts registry — see DiscountRegistryEntry /
    # DiscountRegistryService. One row per discount-grant attempt through its whole lifecycle
    # (pending -> materialized or rejected), never joined at query time from DiscountRule +
    # ApprovalRequest.
    type DiscountRegistryEntry {
        id: ID!
        uuid: String!
        "Human-facing business number, taken when the request is filed; the grant it becomes keeps it."
        number: String!
        createdAt: DateTime!
        "The DiscountRule.erpId the entry materializes into; a renewal names it. Null for ERP rules."
        ruleErpId: String
        discountRuleId: ID
        status: String!
        priceTypeCode: String
        facetCode: String
        facetValueCode: String
        percent: Int
        "The threshold steps of terms given as a ladder; null for a flat percent."
        ladder: LadderScale
        "additional-discount | final-discount (from the list price) | fixed-price (per unit)"
        benefitType: String!
        "Minor units per unit, for a fixed price."
        fixedPrice: Int
        currencyCode: String
        "The chosen products of a fixed price."
        productIds: [ID!]
        validFrom: DateTime
        validTo: DateTime
        justification: String
        counterpartyIds: [String!]
        title: String
        contractCommitmentId: ID
        "Numbers of the contract and the commitment the terms were given against, as they were when filed."
        contractNumber: String
        commitmentNumber: String
        commitmentExceptionReason: String
        "do_not_renew | stop | recalculate | target_only"
        commitmentMissAction: String
        "none | own | customer-signed; the cap on the percent follows it"
        commitmentLevel: String
        "Set when a manager ended the term early; it no longer applies from this moment."
        stoppedAt: DateTime
        stopReason: String
        stoppedByName: String
        "Set while the commitment it was given against is being judged as not fulfilled; the discount does not apply."
        frozenAt: DateTime
        "The request asked to sell under the floor price."
        allowsBelowFloor: Boolean!
        "Who pays, in percent; information only (own and supplier shares make 100 when both are given)."
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        "Shown to the named customers in their portal."
        publishedToClient: Boolean!
        "Who filed the request, as it was when filed; null for ERP rules."
        initiatorAdministratorId: String
        initiatorName: String
        "The partners the named customers belonged to when the request was filed."
        partnerIds: [String!]
        partnerNames: String
        template: DocumentTemplateRef
    }

    # The registry entry a filed grant request starts as; its status follows the approval.
    type DiscountGrantRequestResult {
        id: ID!
        number: String!
        status: String!
    }

    type DiscountRegistryEntryList {
        items: [DiscountRegistryEntry!]!
        totalItems: Int!
    }

    input DiscountRegistryListOptions {
        "mine (initiated by the caller), team (with every subordinate) or all; it only narrows."
        ownership: String
        "Leaves out the mechanics of marketing activities: special terms are listed without them."
        excludeMarketing: Boolean
        take: Int
        skip: Int
        priceTypeCode: String
        # active | expiring-soon | expired | stopped | pending | rejected
        status: String
        "Substring match against the number, price type, product group and customer names."
        search: String
        "Narrows to entries that apply to this customer: its own and the company-wide ones."
        counterpartyId: ID
        filter: DiscountRegistryFilterParameter
        sort: DiscountRegistrySortParameter
    }

    "Filtered on the server inside the caller's visible set; field names are a fixed whitelist."
    input DiscountRegistryFilterParameter {
        number: StringOperators
        createdAt: DateOperators
        customer: GroupStringOperators
        priceType: StringOperators
        productGroup: StringOperators
        percent: NumberOperators
        "additional-discount | final-discount | fixed-price"
        benefitType: StringOperators
        validFrom: DateOperators
        validTo: DateOperators
        "draft | active | expiring-soon | expired | stopped | pending | rejected"
        status: StringOperators
        title: StringOperators
        contract: StringOperators
        commitment: StringOperators
        hasCommitment: BooleanOperators
        belowFloor: BooleanOperators
        "Administrator ids of who filed the request."
        initiator: StringOperators
        initiatorName: StringOperators
        "Partner ids; a request matches when one of its partners is picked."
        partner: StringOperators
        partnerName: StringOperators
        _and: [DiscountRegistryFilterParameter!]
        _or: [DiscountRegistryFilterParameter!]
    }

    input DiscountRegistrySortParameter {
        number: SortOrder
        createdAt: SortOrder
        customer: SortOrder
        priceType: SortOrder
        productGroup: SortOrder
        percent: SortOrder
        benefitType: SortOrder
        validFrom: SortOrder
        validTo: SortOrder
        status: SortOrder
        title: SortOrder
        contract: SortOrder
        commitment: SortOrder
        initiatorName: SortOrder
        partnerName: SortOrder
    }

    extend type Mutation {
        "Shows the special terms to the named customers once the approval is settled; withdrawing is always allowed."
        publishSpecialTerms(id: ID!, published: Boolean!): DiscountRegistryEntry!
        "Ends approved special terms now; needs a reason. A repeated call changes nothing. Same right and visibility as filing."
        stopSpecialTerms(id: ID!, reason: String!): DiscountRegistryEntry!
    }

    extend type Query {
        "The id the terms' applicability scope is saved under; a draft answers only to its initiator."
        discountGrantScopeUuid(id: ID!): String!
    }
`;
