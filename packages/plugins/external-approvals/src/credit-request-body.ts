import { Logger } from '@nestjs/common';

import { CREDIT_APPROVAL_TYPE, loggerCtx } from './types';
import type { CreditApprovalBody, CreditFacts, UserRef } from './types';

export interface CreditBodyOptions {
    sourceId: string;
    managerPublicUrl?: string;
}

export function kopecksToDecimal(kopecks: number): number {
    return Number((Math.round(kopecks) / 100).toFixed(2));
}

export function rublesToDecimal(rubles: number): number {
    return kopecksToDecimal(Math.round(rubles * 100));
}

// The assigned manager starts the approval for a customer-placed order; kept in one place until the service team confirms it.
export function initiatorFor(managerErpId: string): UserRef {
    return { system: 'erp', id: managerErpId };
}

export function documentUrlFor(base: string | undefined, orderCode: string): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base)
        ? new URL(`/orders/${encodeURIComponent(orderCode)}`, base)
        : null;
    if (url?.protocol === 'https:') return url.toString();
    Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
    return undefined;
}

export function buildCreditRequestBody(
    facts: CreditFacts,
    version: number,
    options: CreditBodyOptions,
): CreditApprovalBody {
    const manager = initiatorFor(facts.managerErpId);
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    return {
        source: options.sourceId,
        approvalType: CREDIT_APPROVAL_TYPE,
        documentId: facts.orderUuid,
        documentVersion: version,
        initiator: manager,
        counterparty: { id: facts.counterpartyErpId, name: facts.counterpartyName },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        participants: { manager },
        credit: {
            limit: facts.creditLimitRubles,
            currentDebt: rublesToDecimal(facts.creditBalanceRubles + facts.openUnconfirmedRubles),
            orderAmount: kopecksToDecimal(facts.orderTotalKopecks),
            overdueDays: facts.overdueDays,
            ...(facts.reason && { reason: facts.reason }),
        },
    };
}
