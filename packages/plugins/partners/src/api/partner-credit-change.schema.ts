import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerCreditChangeApiExtensions: DocumentNode = gql`
    input PartnerCreditChangeInput {
        partnerId: ID!
        "Decimal amount with up to 2 digits; leave empty to keep the amount."
        requestedAmount: String
        "Leave empty to keep the term."
        requestedTermDays: Int
        "Required to send; optional for a preview."
        justification: String
    }

    "A level below the request would break. Codes: PARTNER_AMOUNT_BELOW_POOLS, PARTNER_TERM_BELOW_COUNTERPARTY."
    type PartnerCreditViolation {
        code: String!
        "amount or days."
        figure: String!
        exceededBy: Float!
        message: String!
    }

    type PartnerCreditChangePreview {
        valid: Boolean!
        currency: String!
        currentAmount: String
        requestedAmount: String
        currentTermDays: Int
        requestedTermDays: Int
        violations: [PartnerCreditViolation!]!
    }

    type PartnerCreditStatusFact {
        "amount or days."
        figure: String
        "Always counterparty for a partner request."
        capLevel: String
        exceededBy: Float
    }

    type PartnerCreditChange {
        id: ID!
        number: String!
        "submitted, approved, rejected, returned, cancelled or stale."
        status: String!
        partnerId: ID!
        currency: String!
        justification: String!
        "Figures are empty for a caller without the credit right."
        currentAmount: String
        requestedAmount: String
        currentTermDays: Int
        requestedTermDays: Int
        "English text of the reason; null for a request read without ReadCounterpartyCredit when it carries figures."
        statusReason: String
        "Set when the request went stale: PARTNER_RETIRED, BASELINE_CHANGED or CAP_EXCEEDED; the client translates it."
        statusReasonCode: String
        statusReasonFacts: [PartnerCreditStatusFact!]
        createdAt: DateTime!
        decidedAt: DateTime
    }

    extend type Query {
        partnerCreditChangePreview(input: PartnerCreditChangeInput!): PartnerCreditChangePreview!
        partnerCreditChangeRequests(partnerId: ID!): [PartnerCreditChange!]!
    }

    extend type Mutation {
        requestPartnerCreditChange(input: PartnerCreditChangeInput!): PartnerCreditChange!
    }
`;
