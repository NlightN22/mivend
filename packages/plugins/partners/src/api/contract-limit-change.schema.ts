import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const contractLimitChangeApiExtensions: DocumentNode = gql`
    input ContractLimitChangeLineInput {
        contractId: ID!
        "Decimal amount with up to 2 digits; leave empty to keep the limit."
        requestedLimit: String
        "Leave empty to keep the days."
        requestedDebtDays: Int
    }

    input ContractLimitChangeInput {
        counterpartyId: ID!
        lines: [ContractLimitChangeLineInput!]!
        "Required to send; optional for a preview."
        justification: String
    }

    "One line of the approval: the derived counterparty line or a contract."
    type ContractLimitChangeLine {
        "counterparty or contract."
        level: String!
        subjectId: String!
        contractId: ID
        name: String!
        currentLimit: Float
        requestedLimit: Float
        currentDebtDays: Int
        requestedDebtDays: Int
    }

    "A cap of a higher level the request would break. Codes: PARTNER_AMOUNT_EXCEEDED, PARTNER_TERM_EXCEEDED, COUNTERPARTY_DAYS_EXCEEDED."
    type ContractLimitViolation {
        code: String!
        capLevel: String!
        subjectLevel: String!
        subjectName: String!
        "amount or days."
        figure: String!
        "Empty for a partner-level cap: the caller may not see the partner."
        cap: Float
        requested: Float
        exceededBy: Float!
        message: String!
    }

    type ContractLimitMainContractStep {
        contractId: ID!
        requiredDebtDays: Int!
    }

    "The partner credit change that must be approved first."
    type ContractLimitPartnerStep {
        "Why the caller cannot file it: NO_RIGHT, OUT_OF_SCOPE or NO_ERP_ID; null when they can."
        blockedBy: String
        "This and the figures below are empty when the caller may not see the partner."
        partnerId: ID
        requiredAmount: String
        requiredTermDays: Int
        openRequestNumber: String
    }

    type ContractLimitUpperLevels {
        mainContract: ContractLimitMainContractStep
        "NO_MAIN_CONTRACT or MAIN_LOWERED when the days breach has no main contract to raise."
        daysBlock: String
        partner: ContractLimitPartnerStep
    }

    type ContractLimitChangePreview {
        upperLevels: ContractLimitUpperLevels!
        valid: Boolean!
        currency: String!
        lines: [ContractLimitChangeLine!]!
        violations: [ContractLimitViolation!]!
    }

    "A figure behind a stale reason; the amount is empty for a caller without the credit right."
    type ContractLimitStatusFact {
        contractName: String
        contractNumber: String
        "amount or days."
        figure: String
        "partner, counterparty or contract."
        capLevel: String
        exceededBy: Float
    }

    type ContractLimitChange {
        id: ID!
        number: String!
        "submitted, approved, rejected, returned, cancelled or stale."
        status: String!
        counterpartyId: ID!
        currency: String!
        justification: String!
        lines: [ContractLimitChangeLine!]!
        "English text of the reason; null for a CAP_EXCEEDED request read without ReadCounterpartyCredit, since it carries figures."
        statusReason: String
        "Set when the request went stale: CONTRACT_MISSING, BASELINE_CHANGED or CAP_EXCEEDED; the client translates it."
        statusReasonCode: String
        statusReasonFacts: [ContractLimitStatusFact!]
        createdAt: DateTime!
        decidedAt: DateTime
    }

    extend type Query {
        contractLimitChangePreview(input: ContractLimitChangeInput!): ContractLimitChangePreview!
        contractLimitChangeRequests(contractId: ID, counterpartyId: ID): [ContractLimitChange!]!
    }

    extend type Mutation {
        requestContractLimitChange(input: ContractLimitChangeInput!): ContractLimitChange!
    }
`;
