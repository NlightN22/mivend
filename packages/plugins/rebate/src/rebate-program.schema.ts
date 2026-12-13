import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateProgramSchema: DocumentNode = gql`
    type RebateProgram {
        uuid: String!
        number: String!
        version: Int!
        status: String!
        templateUuid: String!
        templateVersion: Int!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        scale: [RebateScaleStep!]!
        limitPerParticipant: Float
        limitProgram: Float
        goalKind: String!
        goalAmount: Float
        basePeriodFrom: String
        basePeriodTo: String
        zeroBaseAllowed: Boolean!
        budgetPolicy: String!
    }

    type RebateProgramParticipation {
        uuid: String!
        programUuid: String!
        programVersion: Int!
        partnerUuid: String!
        baseAmount: Float
        goalAmount: Float
        commitmentUuid: String
        joiningMode: String!
        joinedAt: DateTime!
        status: String!
        exitedOn: String
    }

    input SaveRebateProgramDraftInput {
        uuid: String
        expectedVersion: Int
        templateUuid: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        settlementInterval: String!
        metric: String!
        scale: [RebateScaleStepInput!]!
        limitPerParticipant: Float
        limitProgram: Float
        goalKind: String!
        goalAmount: Float
        basePeriodFrom: String
        basePeriodTo: String
        zeroBaseAllowed: Boolean
        budgetPolicy: String!
    }

    extend type Query {
        rebateProgram(uuid: String!): RebateProgram
        rebatePrograms(take: Int): [RebateProgram!]!
        rebateProgramParticipants(programUuid: String!, take: Int): [RebateProgramParticipation!]!
        rebateProgramProgress(programUuid: String!, partnerUuid: String!): RebateProgress
    }

    extend type Mutation {
        saveRebateProgramDraft(input: SaveRebateProgramDraftInput!): RebateProgram!
        activateRebateProgram(uuid: String!): RebateProgram!
        suspendRebateProgram(uuid: String!): RebateProgram!
        endRebateProgram(uuid: String!): RebateProgram!
        joinRebateProgram(
            programUuid: String!
            partnerUuid: String!
            goalAmount: Float
            baseAmount: Float
        ): RebateProgramParticipation!
        exitRebateProgram(
            programUuid: String!
            partnerUuid: String!
            exitDate: String
        ): RebateProgramParticipation!
    }
`;
