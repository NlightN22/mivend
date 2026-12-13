import { boundedDays, nonNegative } from '../credit-request-body';
import type { UserRef } from '../types';

export const PARTNER_CREDIT_CHANGE_APPROVAL_TYPE = 'partner.credit-change';

export const MAX_COUNTERPARTIES = 50;

export interface PartnerCreditCounterpartyFact {
    id: string;
    name: string;
    poolLimit: number;
    termDays: number;
}

export interface PartnerCreditFacts {
    requestUuid: string;
    number: string;
    version: number;
    partnerUuid: string;
    partnerNumber: string;
    partnerName: string;
    currency: string;
    currentAmount: string | null;
    requestedAmount: string | null;
    currentTermDays: number | null;
    requestedTermDays: number | null;
    counterparties: PartnerCreditCounterpartyFact[];
    counterpartiesTotal: number;
    justification: string;
    initiatorErpId: string;
}

export interface PartnerCreditBody {
    source: string;
    approvalType: typeof PARTNER_CREDIT_CHANGE_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    partnerCreditChange: {
        partner: { id: string; number: string; name: string };
        currentLimit: number;
        requestedLimit: number;
        currentTermDays: number;
        requestedTermDays: number;
        counterparties: PartnerCreditCounterpartyFact[];
        counterpartiesTotal: number;
        justification: string;
    };
}

const amountOf = (value: string | null): number => nonNegative(value === null ? 0 : Number(value));
const daysOf = (value: number | null): number => boundedDays(value ?? 0);

// A first figure is sent with the current one as 0; routing and approvers are the service's, none is named here.
export function buildPartnerCreditBody(
    facts: PartnerCreditFacts,
    options: { sourceId: string },
): PartnerCreditBody {
    return {
        source: options.sourceId,
        approvalType: PARTNER_CREDIT_CHANGE_APPROVAL_TYPE,
        documentId: facts.requestUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        partnerCreditChange: {
            partner: {
                id: facts.partnerUuid,
                number: facts.partnerNumber.slice(0, 100),
                name: facts.partnerName.slice(0, 200) || facts.partnerNumber.slice(0, 200),
            },
            currentLimit: amountOf(facts.currentAmount),
            requestedLimit: amountOf(facts.requestedAmount),
            currentTermDays: daysOf(facts.currentTermDays),
            requestedTermDays: daysOf(facts.requestedTermDays),
            counterparties: facts.counterparties.slice(0, MAX_COUNTERPARTIES).map(c => ({
                id: c.id.slice(0, 128),
                name: c.name.slice(0, 200) || c.id.slice(0, 200),
                poolLimit: nonNegative(c.poolLimit),
                termDays: boundedDays(c.termDays),
            })),
            counterpartiesTotal: Math.max(0, Math.round(facts.counterpartiesTotal)),
            justification: facts.justification.trim().slice(0, 4000),
        },
    };
}
