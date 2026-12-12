import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerDefectWorklistsApiExtensions: DocumentNode = gql`
    "An active partner with no responsible manager."
    type UnmanagedPartner {
        id: ID!
        number: String!
        name: String!
        "Open counterparties of the partner that the caller can see."
        counterpartyCount: Int!
        "Distinct current (direct) ERP group names of those counterparties, at most 5."
        groupNames: [String!]!
        "Managers the ERP stream carries for those counterparties (owner and team), by administrator name where one exists, at most 10."
        erpManagers: [String!]!
        createdAt: DateTime!
    }

    type UnmanagedPartnerList {
        items: [UnmanagedPartner!]!
        totalItems: Int!
    }

    "An active portal login of a counterparty that has no current partner."
    type PortalUserWithoutPartner {
        userId: ID!
        emailAddress: String!
        firstName: String!
        lastName: String!
        portalRole: String
        counterpartyId: ID!
        counterpartyName: String!
        "Current (direct) ERP group name of the counterparty; empty when it has none."
        groupName: String!
    }

    type PortalUserWithoutPartnerList {
        items: [PortalUserWithoutPartner!]!
        totalItems: Int!
    }

    extend type Query {
        "Active, live partners with no responsible manager, at most 50 per page. The whole-company partner scope sees all of them; a narrower one sees those with an open counterparty it can see."
        partnersWithoutManager(
            filter: PartnerFilterParameter
            take: Int
            skip: Int
        ): UnmanagedPartnerList!
        "Active portal logins whose counterparty has no current partner, inside the caller's counterparty scope (ReadPartners and ManageCounterpartyPortalAccess), at most 50 per page."
        portalUsersWithoutPartner(
            filter: CounterpartyFilterParameter
            take: Int
            skip: Int
        ): PortalUserWithoutPartnerList!
    }
`;
