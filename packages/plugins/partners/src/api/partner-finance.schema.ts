import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerFinanceApiExtensions: DocumentNode = gql`
    "Ledger figures of one counterparty in one currency, minor units; debt is the positive balance, overdue is capped at the balance."
    type PartnerFinanceFigure {
        currency: String!
        balanceMinor: Money!
        debtMinor: Money!
        overdueMinor: Money!
    }

    "One visible counterparty of the partner; hasData is false (figures empty, used null) when the ledger has no balance row for it."
    type PartnerFinanceCounterparty {
        counterpartyId: ID!
        name: String!
        inn: String
        isActive: Boolean!
        hasData: Boolean!
        "When the counterparty's ledger balance was last updated."
        dataAsOf: DateTime
        "The counterparty's own credit limit in the limit currency; null when none is set."
        limitMinor: Money
        "Debt in the limit currency; null without ledger data."
        usedMinor: Money
        figures: [PartnerFinanceFigure!]!
    }

    "Partner totals in one currency over the counterparties that have ledger data, with the aging of the open amount."
    type PartnerFinanceCurrency {
        currency: String!
        balanceMinor: Money!
        debtMinor: Money!
        overdueMinor: Money!
        notDueMinor: Money!
        overdue1to30Minor: Money!
        overdue31to60Minor: Money!
        overdueOver60Minor: Money!
    }

    """
    Receivables of a partner: the sum over its visible open counterparties of the ledger (settlement) figures, never
    recomputed from orders and never summed across currencies. Used and available are in the limit currency (the
    channel default) against the partner credit limit; without a limit the partner is on prepayment.
    """
    type PartnerFinance {
        partnerId: ID!
        limitCurrency: String!
        "False when the partner credit limit is empty or zero: no usage bar."
        hasCredit: Boolean!
        creditLimitMinor: Money
        "Null when no visible counterparty has ledger data."
        usedMinor: Money
        "Limit minus used; negative when the limit is exceeded; null without a limit or without data."
        availableMinor: Money
        currencies: [PartnerFinanceCurrency!]!
        counterparties: [PartnerFinanceCounterparty!]!
        counterpartiesVisible: Int!
        "Visible counterparties with no ledger balance row; their figures are not in the totals."
        counterpartiesWithoutData: Int!
        "The oldest last change among the counterparties that have data; 1C sends only changes, so a quiet counterparty is old without being stale."
        dataAsOf: DateTime
        "The newest settlement write company-wide: the freshness of the exchange; the stale warning is judged on it."
        exchangeAsOf: DateTime
    }

    extend type Query {
        "Receivables of one partner over its visible counterparties (ReadPartners and ReadCounterpartyCredit); null outside the caller's scope; at most 500 counterparties, else QUERY_TOO_LARGE."
        partnerFinance(partnerId: ID!): PartnerFinance
    }
`;
