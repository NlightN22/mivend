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
        "Calendar day YYYY-MM-DD the site joined the partner; empty in the defect list."
        validFrom: String
    }

    type PartnerSiteList {
        items: [PartnerSite!]!
        totalItems: Int!
    }

    extend type Query {
        partnerSites(partnerId: ID!, take: Int, skip: Int): PartnerSiteList!
        "Link picker: sites by address or name among the caller's visible counterparties, at most 20."
        siteSearch(term: String!): [PartnerSite!]!
        "Sites without a usable address or coordinates inside the caller's counterparty scope."
        siteDefects(take: Int, skip: Int): PartnerSiteList!
    }

    extend type Mutation {
        linkPartnerSite(partnerId: ID!, siteId: ID!): PartnerSiteList!
        unlinkPartnerSite(partnerId: ID!, siteId: ID!): PartnerSiteList!
    }
`;
