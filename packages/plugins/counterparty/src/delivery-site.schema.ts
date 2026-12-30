import gql from 'graphql-tag';

export const deliverySiteTypes = gql`
    "A site an order may be delivered to: own sites first, then those of the partner's other counterparties (shown with a warning, never refused)."
    type DeliverySite {
        point: TradingPoint!
        counterpartyId: ID!
        counterpartyName: String!
        own: Boolean!
    }
`;

export const deliverySiteShopSchema = gql`
    ${deliverySiteTypes}

    extend type Query {
        myDeliverySites: [DeliverySite!]!
    }
`;

export const deliverySiteAdminSchema = gql`
    ${deliverySiteTypes}

    extend type Query {
        "Needs ReadCounterparty; empty for a counterparty the caller does not see."
        deliverySites(counterpartyId: ID!): [DeliverySite!]!
    }
`;
