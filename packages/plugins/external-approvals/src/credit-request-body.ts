import { customerUrlFor, documentNumberOf, httpsLink } from './request-links';
import { CREDIT_APPROVAL_TYPE } from './types';
import type { CreditApprovalBody, CreditFacts, UserRef } from './types';

export interface CreditBodyOptions {
    sourceId: string;
    managerPublicUrl?: string;
}

export function kopecksToDecimal(kopecks: number): number {
    return Number((Math.round(kopecks) / 100).toFixed(2));
}

// The approvals service rejects a negative amount (an overpayment is a zero debt), one above its cap and days outside 0..36500.
export const MAX_AMOUNT = 1_000_000_000_000_000;
export const nonNegative = (value: number): number => Math.min(MAX_AMOUNT, Math.max(0, value));
export const MAX_OVERDUE_DAYS = 36_500;
export const boundedDays = (days: number): number =>
    Math.min(MAX_OVERDUE_DAYS, Math.max(0, Math.round(days)));

export function rublesToDecimal(rubles: number): number {
    return kopecksToDecimal(Math.round(rubles * 100));
}

// The assigned manager starts the approval for a customer-placed order; kept in one place until the service team confirms it.
export function initiatorFor(managerErpId: string): UserRef {
    return { system: 'erp', id: managerErpId };
}

export function documentUrlFor(base: string | undefined, orderCode: string): string | undefined {
    return httpsLink(base, `/orders/${encodeURIComponent(orderCode)}`);
}

export interface CounterpartyPart {
    id: string;
    name: string;
    url?: string;
}

export function counterpartyPart(
    erpId: string,
    name: string,
    counterpartyId: number | undefined,
    base: string | undefined,
): CounterpartyPart {
    const url = counterpartyId === undefined ? undefined : customerUrlFor(base, counterpartyId);
    return { id: erpId.slice(0, 128), name: name.slice(0, 200), ...(url && { url }) };
}

export function buildCreditRequestBody(
    facts: CreditFacts,
    version: number,
    options: CreditBodyOptions,
): CreditApprovalBody {
    const manager = initiatorFor(facts.managerErpId);
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    const documentNumber = documentNumberOf(facts.orderCode);
    return {
        source: options.sourceId,
        approvalType: CREDIT_APPROVAL_TYPE,
        documentId: facts.orderUuid,
        documentVersion: version,
        initiator: manager,
        ...(documentNumber && { documentNumber }),
        counterparty: counterpartyPart(
            facts.counterpartyErpId,
            facts.counterpartyName,
            facts.counterpartyId,
            options.managerPublicUrl,
        ),
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        participants: { manager },
        credit: {
            limit: nonNegative(facts.creditLimitRubles),
            currentDebt: nonNegative(
                rublesToDecimal(facts.creditBalanceRubles + facts.openUnconfirmedRubles),
            ),
            orderAmount: nonNegative(kopecksToDecimal(facts.orderTotalKopecks)),
            overdueDays: boundedDays(facts.overdueDays),
            ...(facts.reason && { reason: facts.reason }),
        },
    };
}
