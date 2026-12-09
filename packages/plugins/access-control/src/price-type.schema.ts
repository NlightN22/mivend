export const priceTypeSdl = `
    type PriceType {
        id: ID!
        code: String!
        "The ERP id contracts and prices refer to"
        externalId: String
        name: String!
        isActive: Boolean!
        visibility: String!
    }

    extend type Customer {
        priceType: PriceType
    }

    extend type Query {
        priceTypes: [PriceType!]!
    }

    extend type Mutation {
        upsertPriceType(code: String!, name: String!): PriceType!
    }
`;
