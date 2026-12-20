import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebatePartnerCardSchema: DocumentNode = gql`
    type RebatePartnerAgreement {
        agreement: RebateAgreement!
        progress: RebateProgress
        "What the turnover to date pays by the scale, capped by the limit; a forecast, never a settled amount."
        forecastAmount: Float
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
        forecastAmount: Float
        "Joined, but definitely outside the program scope now."
        outsideScope: Boolean!
    }

    type RebatePartnerAvailableProgram {
        programUuid: String!
        number: String!
        currency: String!
        periodFrom: String!
        periodTo: String!
        scale: [RebateScaleStep!]!
        goalKind: String!
        goalAmount: Float
        "The partner left this program before: joining files a new application for approval."
        rejoin: Boolean!
    }

    type RebatePartnerSettlement {
        settlement: RebateSettlement!
        "'agreement' or 'program'; for a program settlement.agreementUuid is the participation."
        sourceKind: String!
        "Uuid and number of the agreement or of the program."
        sourceUuid: String!
        sourceNumber: String!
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
