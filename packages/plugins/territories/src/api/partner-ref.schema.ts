import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerRefSchema: DocumentNode = gql`
    "The current partner of the counterparty of a row."
    type TerritoryRowPartner {
        id: ID!
        number: String!
        name: String!
    }

    extend type UnassignedCounterparty {
        "Null when there is none or it is outside the caller's partner scope."
        partner: TerritoryRowPartner
    }

    extend type TerritoryProductViolation {
        "Null when there is none or it is outside the caller's partner scope."
        partner: TerritoryRowPartner
    }

    extend type ProductUncoveredCustomer {
        "Null when there is none or it is outside the caller's partner scope."
        partner: TerritoryRowPartner
    }

    extend type TerritoryProductTransferCustomer {
        "Null when there is none or it is outside the caller's partner scope."
        partner: TerritoryRowPartner
    }

    extend type TerritoryProductConflict {
        "Null when there is none or it is outside the caller's partner scope."
        partner: TerritoryRowPartner
    }
`;
