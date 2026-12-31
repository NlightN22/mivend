import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerEquipmentApiExtensions: DocumentNode = gql`
    extend type Query {
        "Equipment blocks of the open counterparties of a partner, apart from the goods credit figures"
        partnerEquipmentBlocks(partnerId: ID!): [EquipmentBlock!]!
    }
`;
