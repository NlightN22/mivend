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
        segment: String
        relationshipType: String
        "Code of the default price type."
        defaultPriceType: String
        "Counterparties linked today."
        counterpartyCount: Int!
        createdAt: DateTime!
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
        "Calendar day YYYY-MM-DD the counterparty joined the partner."
        validFrom: String!
    }

    type PartnerCounterpartyList {
        items: [PartnerCounterparty!]!
        totalItems: Int!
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
        segment: StringOperators
        relationshipType: StringOperators
        defaultPriceType: StringOperators
        responsibleId: StringOperators
        inn: StringOperators
        counterpartyName: StringOperators
        createdAt: DateOperators
        _and: [PartnerFilterParameter!]
        _or: [PartnerFilterParameter!]
    }

    input PartnerSortParameter {
        number: SortOrder
        name: SortOrder
        segment: SortOrder
        createdAt: SortOrder
    }

    input PartnerInput {
        name: String!
        responsibleAdministratorId: ID
        segment: String
        relationshipType: String
        defaultPriceType: String
    }

    input PartnerCreateInput {
        "The partner starts with this counterparty; it must not belong to another partner."
        counterpartyId: ID!
        "Defaults to the counterparty name."
        name: String
        "Defaults to the creator."
        responsibleAdministratorId: ID
        segment: String
        relationshipType: String
        defaultPriceType: String
    }

    extend type Query {
        partners(options: PartnerListOptions): PartnerList!
        partner(id: ID!): Partner
        "Whom the caller may name responsible: themselves and the reporting subtree (EditPartners)."
        partnerResponsibleCandidates: [PartnerPerson!]!
        partnerCounterparties(partnerId: ID!, take: Int, skip: Int): PartnerCounterpartyList!
    }

    extend type Mutation {
        createPartner(input: PartnerCreateInput!): Partner!
        updatePartner(id: ID!, input: PartnerInput!): Partner!
        linkPartnerCounterparty(partnerId: ID!, counterpartyId: ID!): Partner!
        unlinkPartnerCounterparty(partnerId: ID!, counterpartyId: ID!): Partner!
    }
`;
