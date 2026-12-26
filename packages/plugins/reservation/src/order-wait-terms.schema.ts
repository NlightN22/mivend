import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const adminOrderWaitTermsSchema: DocumentNode = gql`
    type OrderWaitTerm {
        "confirmation-wait | reserve | end-reminder | prepaid-release | soft-hold"
        kind: String!
        days: Int
        endsAt: DateTime
        "plugin-default | branch-prepayment-days | typed-by-manager | approved-request | settled-payment | soft-hold-setting"
        source: String!
        "The ceiling the term was cut to, for an automatic reserve."
        limitDays: Int
        "Codes of what the term depends on: route, payment-kind, branch-ceiling, approval, ..."
        dependsOn: [String!]!
    }

    type OrderWaitTerms {
        terms: [OrderWaitTerm!]!
        "When mivend cancels the order by itself; null when it never does."
        autoCancelAt: DateTime
        autoCancelReason: String
    }

    extend type Order {
        "Every wait term that applies to this order now, with its source and dependencies."
        waitTerms: OrderWaitTerms!
    }
`;
