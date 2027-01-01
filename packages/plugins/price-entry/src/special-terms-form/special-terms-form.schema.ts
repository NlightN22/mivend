import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const specialTermsFormSchema: DocumentNode = gql`
    "A printed paper form of special terms for the customer to sign; the stored PDF is what downloadUrl serves, whatever the template says now."
    type SpecialTermsForm {
        uuid: String!
        "Numeric document number; the form of a registry row is also named <terms number>-<this number>."
        number: String!
        "Null for a blank form."
        entryId: ID
        "'default' when the product's own body printed, 'uploaded' for an approved upload; null before this was recorded."
        bodySource: String
        issuedAt: DateTime!
        issuedByName: String!
        downloadUrl: String!
    }

    extend type Query {
        "Newest first, at most 50; the row must be visible to the caller."
        specialTermsForms(entryId: ID!): [SpecialTermsForm!]!
    }

    extend type Mutation {
        "Prints the commitments form of the terms from the approved template; refusals carry TEMPLATE_NOT_FOUND, TEMPLATE_NOT_APPROVED or TEMPLATE_VALUE_MISSING."
        printSpecialTermsForm(entryId: ID!): SpecialTermsForm!
        "Prints the empty form with lines to fill in by hand."
        printBlankSpecialTermsForm: SpecialTermsForm!
    }
`;
