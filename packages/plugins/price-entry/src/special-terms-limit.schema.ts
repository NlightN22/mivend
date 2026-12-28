import gql from 'graphql-tag';

export const specialTermsLimitSchema = gql`
    type SpecialTermsLimit {
        code: String!
        value: Int!
        updatedAt: DateTime!
    }

    extend type Query {
        specialTermsLimits: [SpecialTermsLimit!]!
    }

    extend type Mutation {
        setSpecialTermsLimit(code: String!, value: Int!): SpecialTermsLimit!
    }
`;
