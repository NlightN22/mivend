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
        assortment: RebateAssortment
        growth: RebateGrowth
        scale: [RebateScaleStep!]!
        limitPerParticipant: Float
        limitProgram: Float
        goalKind: String!
        goalAmount: Float
        basePeriodFrom: String
        basePeriodTo: String
        zeroBaseAllowed: Boolean!
        budgetPolicy: String!
        "Participations accrue only after the partner accepted the current terms version."
        requiresAcceptance: Boolean!
        "Below the floor allowed: the floor of the participants reserves nothing for this program."
        belowFloorAllowed: Boolean!
        "Who pays, in percent; information only."
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        "The version the partner has to accept; it rises whenever the approved terms change."
        termsVersion: Int!
        approval: RebateProgramApproval
        "Partners joined now; the only participant figure for a caller who does not see partners"
        participantCount: Int!
    }

    type RebateProgramApproval {
        version: Int!
        state: String!
        comment: String
        detail: String
    }

    type RebateProgramParticipation {
        uuid: String!
        programUuid: String!
        programVersion: Int!
        partnerUuid: String!
        partnerId: String
        partnerName: String
        baseAmount: Float
        goalAmount: Float
        "The partner commitment the goal follows; goalAmount is then the target copied at joining."
        goalPartnerCommitmentUuid: String
        goalPartnerCommitmentNumber: String
        joiningMode: String!
        joinedAt: DateTime!
        "joined, exited, or for a rejoin approval (waiting for the approvers) and declined."
        status: String!
        exitedOn: String
        "Set on a rejoin: turnover counts from this day."
        countedFrom: String
        "Highest terms version the partner accepted; null if never."
        acceptedTermsVersion: Int
        "True when the program requires acceptance and the current terms version is not accepted."
        needsAcceptance: Boolean!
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
        assortment: RebateAssortmentInput
        growth: RebateGrowthInput
        scale: [RebateScaleStepInput!]!
        limitPerParticipant: Float
        limitProgram: Float
        goalKind: String!
        goalAmount: Float
        basePeriodFrom: String
        basePeriodTo: String
        zeroBaseAllowed: Boolean
        budgetPolicy: String!
        "Editable only in a draft; false when omitted."
        requiresAcceptance: Boolean
        belowFloorAllowed: Boolean
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
    }

    extend type Query {
        rebateProgram(uuid: String!): RebateProgram
        rebatePrograms(take: Int, ownership: String): [RebateProgram!]!
        rebateProgramParticipants(programUuid: String!, take: Int): [RebateProgramParticipation!]!
        rebateProgramProgress(programUuid: String!, partnerUuid: String!): RebateProgress
        "True when the partner is definitely outside the program scope now, so it is not participating."
        rebateProgramOutsideScope(programUuid: String!, partnerUuid: String!): Boolean!
    }

    extend type Mutation {
        saveRebateProgramDraft(input: SaveRebateProgramDraftInput!): RebateProgram!
        submitRebateProgram(uuid: String!): RebateProgram!
        suspendRebateProgram(uuid: String!): RebateProgram!
        resumeRebateProgram(uuid: String!): RebateProgram!
        endRebateProgram(uuid: String!): RebateProgram!
        joinRebateProgram(
            programUuid: String!
            partnerUuid: String!
            goalAmount: Float
            goalPartnerCommitmentUuid: String
            baseAmount: Float
            "Shown to the approvers when the partner rejoins after an exit."
            comment: String
        ): RebateProgramParticipation!
        exitRebateProgram(
            programUuid: String!
            partnerUuid: String!
            exitDate: String
        ): RebateProgramParticipation!
    }
`;
