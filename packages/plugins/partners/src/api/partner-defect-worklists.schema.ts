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

    "A live active partner whose normalised name is shared by other partners; a name match is a hint, never proof."
    type SimilarNamePartner {
        id: ID!
        number: String!
        name: String!
        "The normalised name the group shares: lowercase words without legal forms, sorted."
        groupKey: String!
        groupSize: Int!
        responsibleId: ID
        "Empty when the partner has no responsible manager."
        responsibleName: String!
        "Open counterparties of the partner that the caller can see."
        counterpartyCount: Int!
        "Distinct tax ids of those counterparties, at most 10."
        taxIds: [String!]!
        "Distinct current (direct) ERP group names of those counterparties, at most 5."
        groupNames: [String!]!
        createdAt: DateTime!
    }

    type SimilarNamePartnerList {
        items: [SimilarNamePartner!]!
        totalItems: Int!
    }

    input SimilarNamePartnerFilterParameter {
        name: StringOperators
        responsibleId: StringOperators
        inn: StringOperators
        "contains by name, inGroup/notInGroup by the group of an open counterparty the caller sees (a group means its subtree)"
        counterpartyName: GroupStringOperators
        "Number of partners in the group of the row."
        groupSize: NumberOperators
        _and: [SimilarNamePartnerFilterParameter!]
        _or: [SimilarNamePartnerFilterParameter!]
    }

    extend type Query {
        "Partners that share a normalised name with at least one other active live partner in the caller's partner scope, ordered by the shared name so a group is contiguous, at most 50 per page."
        similarNamePartners(
            filter: SimilarNamePartnerFilterParameter
            take: Int
            skip: Int
        ): SimilarNamePartnerList!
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
