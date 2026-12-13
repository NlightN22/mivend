import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerOwnerApiExtensions: DocumentNode = gql`
    type PartnerOwnerHistory {
        id: ID!
        "The position holder is the person who answers for the partner."
        positionName: String!
        administratorId: ID
        "Calendar day YYYY-MM-DD, inclusive."
        validFrom: String!
        "Calendar day YYYY-MM-DD, exclusive; empty while open."
        validTo: String
        changedByName: String
    }

    "The effective account owner of a partner: an individual dated assignment, else the responsible of the primary territory."
    type PartnerOwner {
        ownerAdministratorId: ID
        ownerName: String
        "override or territory; empty when nobody owns the partner."
        source: String
        positionId: ID
        positionName: String
        "Day the current individual assignment started."
        since: String
        "The primary territory the owner is inherited from."
        territoryName: String
        "How the caller reaches the partner: all, own or team (the owner's reporting subtree)."
        visibleVia: String!
        history: [PartnerOwnerHistory!]!
    }

    extend type Query {
        "Empty when the partner is outside the caller's scope."
        partnerOwner(partnerId: ID!): PartnerOwner
    }

    extend type Mutation {
        "Assigns the individual account owner from validFrom (today or later); the target must be in the caller's reporting scope."
        setPartnerOwner(partnerId: ID!, administratorId: ID!, validFrom: String): PartnerOwner
        "Ends the individual assignment from validFrom; the territory owner applies again. Whole-company scope only."
        clearPartnerOwner(partnerId: ID!, validFrom: String): PartnerOwner
    }
`;
