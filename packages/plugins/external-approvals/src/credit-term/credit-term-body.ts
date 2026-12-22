import { boundedDays, nonNegative } from '../credit-request-body';
import { customerUrlFor, linksField, type RequestLink } from '../request-links';
import type { UserRef } from '../types';

export const CREDIT_TERM_APPROVAL_TYPE = 'credit.term-extension';

export interface CreditTermFacts {
    requestUuid: string;
    number: string;
    version: number;
    counterpartyId: number;
    counterpartyErpId: string;
    counterpartyName: string;
    currency: string;
    currentTermDays: number;
    requestedExtraDays: number;
    overdueDays: number;
    amount: number;
    justification: string;
    initiatorErpId: string;
    managerErpId: string | null;
}

export interface CreditTermBody {
    source: string;
    approvalType: typeof CREDIT_TERM_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    links?: RequestLink[];
    participants?: { manager: UserRef };
    creditTermExtension: {
        customer: { id: string; name: string };
        currentTermDays: number;
        requestedTermDays: number;
        overdueDays: number;
        amount: number;
        justification?: string;
    };
}

// The route is decided by the approvals service from days, overdue and amount; nothing here predicts approvers.
export function buildCreditTermBody(
    facts: CreditTermFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): CreditTermBody {
    const documentUrl = customerUrlFor(options.managerPublicUrl, facts.counterpartyId);
    const justification = facts.justification.trim().slice(0, 4000);
    return {
        source: options.sourceId,
        approvalType: CREDIT_TERM_APPROVAL_TYPE,
        documentId: facts.requestUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...linksField([['counterparty', documentUrl]]),
        ...(facts.managerErpId && {
            participants: { manager: { system: 'erp' as const, id: facts.managerErpId } },
        }),
        creditTermExtension: {
            customer: {
                id: facts.counterpartyErpId.slice(0, 128),
                name: facts.counterpartyName.slice(0, 200) || facts.counterpartyErpId.slice(0, 200),
            },
            currentTermDays: boundedDays(facts.currentTermDays),
            requestedTermDays: boundedDays(facts.currentTermDays + facts.requestedExtraDays),
            overdueDays: boundedDays(facts.overdueDays),
            amount: nonNegative(facts.amount),
            ...(justification && { justification }),
        },
    };
}
