import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerCreditTermGapApiExtensions: DocumentNode = gql`
    "One gap in the credit terms of a partner that has a limit: days-empty, main-over-counterparty, days-over-partner or no-distribution (one per partner, without a contract)."
    type CreditTermGap {
        id: ID!
        gapCode: String!
        partnerId: ID!
        partnerNumber: String!
        partnerName: String!
        counterpartyId: ID
        counterpartyName: String
        contractId: ID
        contractNumber: String
        "Deferral days of the contract."
        contractDays: Int
        "Deferral days of the counterparty."
        counterpartyDays: Int
        "Deferral days of the partner; null when it has none."
        partnerDays: Int
        responsibleId: ID
        "Empty when the partner has no responsible manager."
        responsibleName: String!
    }

    type CreditTermGapList {
        items: [CreditTermGap!]!
        totalItems: Int!
    }

    input CreditTermGapFilterParameter {
        gapCode: StringOperators
        partnerId: StringOperators
        responsibleId: StringOperators
        "contains matches the partner name or number"
        name: StringOperators
        partnerNumber: StringOperators
        contractDays: NumberOperators
        _and: [CreditTermGapFilterParameter!]
        _or: [CreditTermGapFilterParameter!]
    }

    input CreditTermGapSort {
        name: SortOrder
        partnerNumber: SortOrder
        gapCode: SortOrder
        contractDays: SortOrder
    }

    extend type Query {
        "Gaps in the credit terms of partners with a limit above zero, over their open counterparties' active credit contracts, inside the caller's scope (ReadPartners and ReadCounterpartyCredit), at most 50 per page, ordered by partner name unless sorted."
        creditTermGaps(
            filter: CreditTermGapFilterParameter
            sort: CreditTermGapSort
            take: Int
            skip: Int
        ): CreditTermGapList!
    }
`;
