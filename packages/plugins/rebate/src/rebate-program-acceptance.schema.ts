import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateProgramAcceptanceSchema: DocumentNode = gql`
    type RebateProgramAcceptance {
        uuid: String!
        number: String!
        programUuid: String!
        partnerUuid: String!
        termsVersion: Int!
        "client, or manager-on-behalf when a manager recorded it"
        channel: String!
        acceptedByName: String!
        acceptedAt: DateTime!
        note: String
    }

    extend type Query {
        "Acceptances of a program, narrowed to the partners the caller sees; one partner when given."
        rebateProgramAcceptances(
            programUuid: String!
            partnerUuid: String
            take: Int
        ): [RebateProgramAcceptance!]!
    }

    extend type Mutation {
        "Records the acceptance of the current terms version for a partner; a repeat returns the stored row."
        recordRebateProgramAcceptanceOnBehalf(
            programUuid: String!
            partnerUuid: String!
            termsVersion: Int!
            note: String
        ): RebateProgramAcceptance!
    }
`;
