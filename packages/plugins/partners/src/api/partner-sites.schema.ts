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

    extend type Query {
        "The sites of the partner's current counterparties plus the sites linked directly, one row per site."
        partnerSites(partnerId: ID!, take: Int, skip: Int): PartnerSiteList!
        "Link picker: sites by address or name among the caller's visible counterparties, at most 20; excludePartnerId leaves out that partner's sites."
        siteSearch(term: String!, excludePartnerId: ID): [PartnerSite!]!
        "Sites without a usable address or coordinates inside the caller's counterparty scope."
        siteDefects(take: Int, skip: Int): PartnerSiteList!
    }

    extend type Mutation {
        "Adds an extra site; a site the partner already has through its counterparty is refused."
        linkPartnerSite(partnerId: ID!, siteId: ID!): PartnerSiteList!
        "Removes a direct link only; a site held through a counterparty is refused."
        unlinkPartnerSite(partnerId: ID!, siteId: ID!): PartnerSiteList!
    }
`;
