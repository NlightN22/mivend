import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerPortalUsersApiExtensions: DocumentNode = gql`
    "A portal login of a counterparty, active or deactivated; read only."
    type PartnerPortalUser {
        id: ID!
        firstName: String!
        lastName: String!
        emailAddress: String!
        portalRole: String
        active: Boolean!
        phoneNumber: String
        "The last successful portal login; null when the user never logged in."
        lastLoginAt: DateTime
    }

    type PartnerPortalCounterparty {
        counterpartyId: ID!
        name: String!
        "All logins of the counterparty; users holds the first ones only."
        userCount: Int!
        users: [PartnerPortalUser!]!
    }

    type PartnerPortalCounterpartyList {
        items: [PartnerPortalCounterparty!]!
        totalItems: Int!
    }

    extend type Query {
        "Portal logins per open counterparty of the partner, within the caller's counterparty visibility (ReadPartners and ManageCounterpartyPortalAccess); take is capped at 50."
        partnerPortalUsers(partnerId: ID!, take: Int, skip: Int): PartnerPortalCounterpartyList!
    }
`;
