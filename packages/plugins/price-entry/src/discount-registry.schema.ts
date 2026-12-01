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
        approvalRequestId: ID
        "The DiscountRule.erpId the entry materializes into; a renewal names it. Null for ERP rules."
        ruleErpId: String
        discountRuleId: ID
        status: String!
        priceTypeCode: String!
        facetCode: String
        facetValueCode: String
        percent: Int!
        validFrom: DateTime!
        validTo: DateTime!
        justification: String
        counterpartyIds: [String!]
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
        take: Int
        skip: Int
        priceTypeCode: String
        # active | expiring-soon | expired | pending | rejected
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
        validFrom: DateOperators
        validTo: DateOperators
        "active | expiring-soon | expired | pending | rejected"
        status: StringOperators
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
        validFrom: SortOrder
        validTo: SortOrder
        status: SortOrder
    }
`;
