import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerSalesDynamicsApiExtensions: DocumentNode = gql`
    extend type Query {
        "Monthly net sales and the dynamics tile of a partner over its visible open counterparties (ReadAnalytics); SalesDynamicsCard comes from the analytics plugin."
        partnerSalesDynamics(partnerId: ID!, input: SalesDynamicsCardInput!): SalesDynamicsCard!
    }
`;
