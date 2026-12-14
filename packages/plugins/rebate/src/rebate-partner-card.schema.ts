import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebatePartnerCardSchema: DocumentNode = gql`
    type RebatePartnerAgreement {
        agreement: RebateAgreement!
        progress: RebateProgress
        confirmedAmount: Float!
    }

    type RebatePartnerProgram {
        programUuid: String!
        number: String!
        status: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        scale: [RebateScaleStep!]!
        limitPerParticipant: Float
        joinedAt: DateTime!
        participationStatus: String!
        exitedOn: String
        progress: RebateProgress
    }

    type RebatePartnerAvailableProgram {
        programUuid: String!
        number: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        scale: [RebateScaleStep!]!
        goalAmount: Float
    }

    type RebatePartnerSettlement {
        settlement: RebateSettlement!
        agreementNumber: String!
        currency: String!
    }

    type RebatePartnerCard {
        activeAgreementCount: Int!
        programCount: Int!
        availableProgramCount: Int!
        agreements: [RebatePartnerAgreement!]!
        programs: [RebatePartnerProgram!]!
        availablePrograms: [RebatePartnerAvailableProgram!]!
        settlements: [RebatePartnerSettlement!]!
    }

    extend type Query {
        rebatePartnerCard(partnerUuid: String!): RebatePartnerCard!
        rebateProgramPartnerCheck(programUuid: String!, partnerUuid: String!): String!
    }
`;
