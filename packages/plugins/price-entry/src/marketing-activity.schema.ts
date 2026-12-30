import gql from 'graphql-tag';

export const marketingActivitySchema = gql`
    "A named, time-bounded promotion. Its mechanic (percent on a product group) is a discount grant request; the status follows that request."
    type MarketingActivity {
        id: ID!
        uuid: String!
        number: String!
        createdAt: DateTime!
        title: String!
        "Short free-text goal of the activity."
        goal: String
        "Planned spend in minor units."
        budget: Float
        "Planned sales of the activity's goods in the period, minor units; null when none."
        targetSales: Float
        "Who pays, in percent; information only."
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        kind: String!
        "active | expiring-soon | expired | stopped | pending | rejected | returned | cancelled"
        status: String!
        "Set when a manager ended the activity early; it no longer applies from this moment."
        stoppedAt: DateTime
        stopReason: String
        stoppedByName: String
        periodFrom: DateTime!
        periodTo: DateTime!
        "all | customers"
        scope: String!
        "For a ladder, the percent of the top step."
        percent: Int!
        "The threshold steps within one order; null for a plain percent."
        ladder: LadderScale
        "Buy the trigger goods, get free units of the gift goods; null for another mechanic."
        gift: GiftMechanic
        "A set of goods with minimum quantities and one percent; null for another mechanic."
        bundle: BundleMechanic
        "Price per unit in minor units of the chosen products or the product group; null for another mechanic."
        fixedPrice: Int
        "The products a fixed price applies to; null for a product group."
        fixedPriceProductIds: [ID!]
        facetCode: String
        productGroup: String
        priceTypeCode: String!
        "Every price type of the activity, the first one being priceTypeCode; two reads per row, ask for it on a single activity only."
        priceTypeCodes: [String!]!
        counterpartyIds: [String!]
        "Current partners of the named customers the caller sees; filled on list rows only."
        partnerNames: String
        justification: String
        publishedToClient: Boolean!
        createdBy: String!
        "The registry entry of the filed discount grant request."
        registryEntryId: ID!
        grantRequestNumber: String!
        template: DocumentTemplateRef
        "The mass rebate program of the activity, if one is linked; it keeps its own rules and accrual."
        rebateProgram: MarketingRebateProgram
        "The activity's further mechanics, each its own approval; empty for a single mechanic."
        mechanicEntries: [MarketingMechanicEntry!]!
    }

    type MarketingRebateProgram {
        uuid: String!
        number: String!
        status: String!
        periodFrom: String!
        periodTo: String!
    }

    type MarketingMechanicEntry {
        registryEntryId: ID!
        number: String!
        status: String!
        kind: String!
        percent: Int!
        fixedPrice: Int
        fixedPriceProductIds: [ID!]
        facetCode: String
        productGroup: String
        gift: GiftMechanic
        bundle: BundleMechanic
    }

    type GiftMechanic {
        triggerProductId: ID!
        triggerQuantity: Int!
        giftProductId: ID!
        giftQuantity: Int!
    }

    type BundlePart {
        productId: ID!
        quantity: Int!
    }

    type BundleMechanic {
        percent: Int!
        parts: [BundlePart!]!
    }

    input GiftMechanicInput {
        triggerProductId: ID!
        triggerQuantity: Int!
        giftProductId: ID!
        giftQuantity: Int!
    }

    input BundlePartInput {
        productId: ID!
        quantity: Int!
    }

    input BundleMechanicInput {
        percent: Int!
        parts: [BundlePartInput!]!
    }

    type MarketingActivityList {
        items: [MarketingActivity!]!
        totalItems: Int!
    }

    input MarketingActivityListOptions {
        "mine (initiated by the caller), team (with every subordinate) or all; it only narrows."
        ownership: String
        take: Int
        skip: Int
        "Substring match against the number, title and product group."
        search: String
        "active | expiring-soon | expired | stopped | pending | rejected | returned | cancelled"
        status: String
        filter: MarketingActivityFilterParameter
        sort: MarketingActivitySortParameter
    }

    "Filtered on the server; field names are a fixed whitelist."
    input MarketingActivityFilterParameter {
        number: StringOperators
        createdAt: DateOperators
        title: StringOperators
        goal: StringOperators
        budget: NumberOperators
        kind: StringOperators
        "active | expiring-soon | expired | stopped | pending | rejected | returned | cancelled"
        status: StringOperators
        periodFrom: DateOperators
        periodTo: DateOperators
        scope: StringOperators
        percent: NumberOperators
        productGroup: StringOperators
        "Partner ids; matches the current partners of the named customers. An activity for all customers names none."
        partner: StringOperators
        _and: [MarketingActivityFilterParameter!]
        _or: [MarketingActivityFilterParameter!]
    }

    input MarketingActivitySortParameter {
        number: SortOrder
        createdAt: SortOrder
        title: SortOrder
        goal: SortOrder
        budget: SortOrder
        kind: SortOrder
        status: SortOrder
        periodFrom: SortOrder
        periodTo: SortOrder
        scope: SortOrder
        percent: SortOrder
        productGroup: SortOrder
    }

    "One further mechanic of an activity: the period, parties and budget are the activity's."
    input MarketingMechanicInput {
        facetCode: String
        facetValueCode: String
        percent: Int
        ladder: LadderScaleInput
        gift: GiftMechanicInput
        bundle: BundleMechanicInput
        fixedPrice: Int
        productIds: [ID!]
    }

    input CreateMarketingActivityInput {
        title: String!
        goal: String
        "Planned spend in minor units, a whole number not below 0."
        budget: Float
        "Planned sales in the period in minor units, a whole number not below 0."
        targetSales: Float
        "Who pays, in percent; information only. Two stated shares make 100."
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        priceTypeCode: String!
        "All selling price types of the activity, the first one being priceTypeCode; omitted means that one only."
        priceTypeCodes: [String!]
        "The product group; omitted for a gift, a bundle or a fixed price on chosen products."
        facetCode: String
        facetValueCode: String
        "Exactly one of percent, ladder, gift, bundle and fixedPrice is given."
        percent: Int
        ladder: LadderScaleInput
        gift: GiftMechanicInput
        bundle: BundleMechanicInput
        fixedPrice: Int
        "Chosen products of a fixed price; the product group stays empty then."
        productIds: [ID!]
        periodFrom: DateTime!
        periodTo: DateTime!
        "Empty or omitted means all customers."
        counterpartyIds: [ID!]
        "The partner chosen in the form; every named counterparty must be its own today."
        partnerId: ID
        justification: String!
        "For named customers: the commitment the terms are given against, or the reason there is none (as for special terms)."
        contractCommitmentId: ID
        commitmentExceptionReason: String
        "A published marketing template; needed as soon as one exists."
        templateUuid: String
        "Up to four further mechanics of the same activity, each approved on its own."
        extraMechanics: [MarketingMechanicInput!]
    }

    extend type Query {
        marketingActivityPage(options: MarketingActivityListOptions): MarketingActivityList!
        marketingActivity(id: ID!): MarketingActivity
    }

    extend type Mutation {
        createMarketingActivity(input: CreateMarketingActivityInput!): MarketingActivity!
        "Links a mass rebate program to the activity, or unlinks it with null. Needs the right to manage programs."
        setMarketingActivityRebateProgram(id: ID!, programUuid: String): MarketingActivity!
        "Shows a settled activity to the customers it names, or withdraws it. Same right as filing."
        publishMarketingActivity(id: ID!, published: Boolean!): MarketingActivity!
        "Ends an approved activity now; needs a reason. A repeated call changes nothing. Same right as filing."
        stopMarketingActivity(id: ID!, reason: String!): MarketingActivity!
    }
`;
