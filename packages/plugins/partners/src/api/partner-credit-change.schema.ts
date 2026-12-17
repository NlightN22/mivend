import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerCreditChangeApiExtensions: DocumentNode = gql`
    input PartnerCreditChangeInput {
        partnerId: ID!
        "Decimal amount with up to 2 digits; leave empty to keep the amount."
        requestedAmount: String
        "Leave empty to keep the term."
        requestedTermDays: Int
        "Contract figures to change; the counterparty lines are derived from them. A request may carry only contract lines."
        contractLines: [PartnerCreditContractLineInput!]
        "Required to send; optional for a preview."
        justification: String
    }

    input PartnerCreditContractLineInput {
        contractId: ID!
        "Decimal limit with up to 2 digits; leave empty to keep it."
        requestedLimit: String
        "Leave empty to keep the term."
        requestedTermDays: Int
    }

    "A level would break. Codes: PARTNER_AMOUNT_BELOW_POOLS, PARTNER_TERM_BELOW_COUNTERPARTY (partner-only request), CONTRACT_AMOUNT_ABOVE_COUNTERPARTY, CONTRACT_DAYS_ABOVE_COUNTERPARTY, COUNTERPARTY_AMOUNT_ABOVE_PARTNER, COUNTERPARTY_DAYS_ABOVE_PARTNER, PARTNER_AMOUNT_REQUIRED, PARTNER_TERM_REQUIRED (request with contract lines)."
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
        "Counterparty lines (derived) then contract lines; empty for a partner-only request."
        lines: [PartnerCreditChangeLine!]!
        violations: [PartnerCreditViolation!]!
    }

    "kind is counterparty or contract; subjectId is the mivend id of that counterparty or contract, externalId its ERP id, counterpartyExternalId the ERP id of the counterparty."
    type PartnerCreditChangeLine {
        kind: String!
        subjectId: ID!
        externalId: String!
        counterpartyExternalId: String!
        number: String!
        name: String!
        currentAmount: String!
        requestedAmount: String!
        currentTermDays: Int!
        requestedTermDays: Int!
    }

    type PartnerCreditStatusFact {
        "amount or days."
        figure: String
        "The level whose cap broke: partner or counterparty."
        capLevel: String
        exceededBy: Float
        contractNumber: String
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
        "Empty for a caller without the credit right."
        lines: [PartnerCreditChangeLine!]!
        "English text of the reason; null for a request read without ReadCounterpartyCredit when it carries figures."
        statusReason: String
        "Set when the request went stale: PARTNER_RETIRED, BASELINE_CHANGED, CONTRACT_MISSING or CAP_EXCEEDED; the client translates it."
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
