import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebatePartiesSchema: DocumentNode = gql`
    "Counterparty the bonus is credited to; linked is false when it left the partner, so nothing is transferred."
    type RebateRecipient {
        counterpartyId: ID!
        erpId: String!
        name: String!
        linked: Boolean!
    }

    extend type RebateAgreement {
        recipient: RebateRecipient
    }

    extend type RebateAgreementRow {
        recipient: RebateRecipient
    }

    extend type RebateSettlementRow {
        recipient: RebateRecipient
    }

    extend type RebateSettlementCard {
        recipient: RebateRecipient
        "Why the settlement is held back from approval and the ERP; RECIPIENT_LEFT_PARTNER, RECIPIENT_NO_CONTRACT or OVERDUE_DEBT, else null."
        sendBlockedReason: String
    }

    extend type RebateProgramParticipation {
        recipient: RebateRecipient
        publishedToClient: Boolean!
    }

    extend type RebateProgram {
        publishedToClient: Boolean!
    }

    extend type Mutation {
        setRebateAgreementRecipient(uuid: String!, counterpartyId: ID!): RebateAgreement!
        "A new recipient for a filed agreement, taken once its approval passes."
        requestRebateRecipientChange(uuid: String!, counterpartyId: ID!): RebateAgreement!
        setRebateParticipationRecipient(
            programUuid: String!
            partnerUuid: String!
            counterpartyId: ID!
        ): RebateProgramParticipation!
        publishRebateProgram(uuid: String!, published: Boolean!): RebateProgram!
        publishRebateParticipation(
            programUuid: String!
            partnerUuid: String!
            published: Boolean!
        ): RebateProgramParticipation!
    }
`;
