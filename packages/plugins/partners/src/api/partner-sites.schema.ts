import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerSitesApiExtensions: DocumentNode = gql`
    "A site of a partner: the evolution of the trading point, shown by reference with its address quality."
    type PartnerSite {
        siteId: ID!
        uuid: String!
        "Numeric reference for people; never an identifier."
        number: String
        name: String!
        "The primary owner counterparty."
        counterpartyId: ID!
        counterpartyName: String!
        "Current (direct) ERP group name of the owner counterparty; empty when it has none."
        groupName: String!
        address: String!
        latitude: Float
        longitude: Float
        "erp, geocoded, manual or legal."
        addressSource: String!
        locationConfirmed: Boolean!
        lastCheckedAt: DateTime
        isActive: Boolean!
        "NO_ADDRESS, NO_LOCATION or INACTIVE."
        defects: [String!]!
        "Calendar day YYYY-MM-DD the site joined the partner; empty outside a partner's list."
        validFrom: String
        "counterparty (the owner counterparty belongs to the partner) or direct; empty outside a partner's list."
        origin: String
        "An open direct link exists; only a direct link can be removed."
        directlyLinked: Boolean!
    }

    type PartnerSiteList {
        items: [PartnerSite!]!
        totalItems: Int!
    }

    "A partner a site belongs to, by reference."
    type SiteRegistryPartner {
        id: ID!
        number: String!
        name: String!
    }

    "A row of the site registry: the site and the partners it belongs to inside the caller's partner scope."
    type SiteRegistryItem {
        siteId: ID!
        uuid: String!
        number: String
        name: String!
        counterpartyId: ID!
        counterpartyName: String!
        address: String!
        latitude: Float
        longitude: Float
        addressSource: String!
        locationConfirmed: Boolean!
        lastCheckedAt: DateTime
        isActive: Boolean!
        "NO_ADDRESS, NO_LOCATION or INACTIVE."
        defects: [String!]!
        partners: [SiteRegistryPartner!]!
    }

    type SiteRegistryList {
        items: [SiteRegistryItem!]!
        totalItems: Int!
    }

    input SiteListOptions {
        take: Int
        skip: Int
        filter: SiteFilterParameter
        sort: SiteSortParameter
    }

    "partnerId and defects (NO_ADDRESS, NO_LOCATION, INACTIVE, UNCONFIRMED) take in/notIn; counterpartyName also takes inGroup/notInGroup (a group means its subtree)."
    input SiteFilterParameter {
        number: StringOperators
        name: StringOperators
        address: StringOperators
        counterpartyName: GroupStringOperators
        partnerId: StringOperators
        defects: StringOperators
        lastCheckedAt: DateOperators
        _and: [SiteFilterParameter!]
        _or: [SiteFilterParameter!]
    }

    input SiteSortParameter {
        number: SortOrder
        name: SortOrder
        address: SortOrder
        counterpartyName: SortOrder
        lastCheckedAt: SortOrder
    }

    extend type Query {
        "All sites of the counterparties the caller sees, filterable by partner, counterparty and defect."
        siteList(options: SiteListOptions): SiteRegistryList!
        "The sites of the partner's current counterparties plus the sites linked directly, one row per site."
        partnerSites(partnerId: ID!, take: Int, skip: Int): PartnerSiteList!
        "Link picker: sites by address or name among the caller's visible counterparties, at most 20; excludePartnerId leaves out that partner's sites."
        siteSearch(term: String!, excludePartnerId: ID): [PartnerSite!]!
        "The sites of one counterparty inside the caller's scope, at most 200."
        counterpartySites(counterpartyId: ID!): [PartnerSite!]!
        "Sites without a usable address or coordinates inside the caller's counterparty scope; filter narrows the queue, at most 200 per page."
        siteDefects(filter: SiteFilterParameter, take: Int, skip: Int): PartnerSiteList!
    }

    extend type Mutation {
        "Adds an extra site; a site the partner already has through its counterparty is refused."
        linkPartnerSite(partnerId: ID!, siteId: ID!): PartnerSiteList!
        "Removes a direct link only; a site held through a counterparty is refused."
        unlinkPartnerSite(partnerId: ID!, siteId: ID!): PartnerSiteList!
    }
`;
