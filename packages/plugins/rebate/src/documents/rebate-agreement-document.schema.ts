import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateAgreementDocumentSchema: DocumentNode = gql`
    "A printed document of an agreement; the stored PDF is what downloadUrl serves, whatever the template says now."
    type RebateAgreementDocument {
        uuid: String!
        agreementUuid: String!
        templateKind: String!
        "Numeric document number; null for prints issued before numbering."
        number: String
        "YYYY-MM of an accrual report."
        reportMonth: String
        "'default' when the product's own body printed, 'uploaded' for an approved upload; null before this was recorded."
        bodySource: String
        issuedAt: DateTime!
        issuedByName: String!
        "Legal name of the organization requisites printed into the document; null when none was found."
        organizationName: String
        downloadUrl: String!
    }

    extend type Query {
        "Newest first, at most 200."
        rebateAgreementDocuments(uuid: String!): [RebateAgreementDocument!]!
    }

    extend type Mutation {
        "Prints the supplement from the approved template and keeps the PDF; refusals carry TEMPLATE_NOT_FOUND, TEMPLATE_NOT_APPROVED or TEMPLATE_VALUE_MISSING (with the placeholder names)."
        printRebateAgreementSupplement(uuid: String!): RebateAgreementDocument!
        "Prints Annex 1 (accrual parameters) built from the agreement; refusals carry TEMPLATE_* or REBATE_ANNEX_SCOPE_UNKNOWN."
        printRebateAgreementAnnex(uuid: String!): RebateAgreementDocument!
        "Prints the accrual report of an ended month (YYYY-MM); refusals carry TEMPLATE_* or REBATE_REPORT_*."
        printRebateAccrualReport(uuid: String!, month: String!): RebateAgreementDocument!
    }
`;
