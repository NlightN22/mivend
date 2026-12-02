import { Logger } from '@nestjs/common';

import { boundedDays, nonNegative } from '../credit-request-body';
import { loggerCtx } from '../types';
import type { UserRef } from '../types';

export const CREDIT_TERM_APPROVAL_TYPE = 'credit.term-extension';

export interface CreditTermFacts {
    requestUuid: string;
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
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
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

function documentUrlFor(base: string | undefined, counterpartyId: number): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL(`/customers/${counterpartyId}`, base) : null;
    if (url?.protocol === 'https:') return url.toString();
    Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
    return undefined;
}

// The route is decided by the approvals service from days, overdue and amount; nothing here predicts approvers.
export function buildCreditTermBody(
    facts: CreditTermFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): CreditTermBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.counterpartyId);
    const justification = facts.justification.trim().slice(0, 4000);
    return {
        source: options.sourceId,
        approvalType: CREDIT_TERM_APPROVAL_TYPE,
        documentId: facts.requestUuid,
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...(facts.managerErpId && {
            participants: { manager: { system: 'erp' as const, id: facts.managerErpId } },
        }),
        creditTermExtension: {
            customer: { id: facts.counterpartyErpId, name: facts.counterpartyName.slice(0, 200) },
            currentTermDays: boundedDays(facts.currentTermDays),
            requestedTermDays: Math.max(
                1,
                boundedDays(facts.currentTermDays + facts.requestedExtraDays),
            ),
            overdueDays: boundedDays(facts.overdueDays),
            amount: nonNegative(facts.amount),
            ...(justification && { justification }),
        },
    };
}
