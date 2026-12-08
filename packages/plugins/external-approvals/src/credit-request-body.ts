import { deriveCreditTriggers } from './credit-triggers';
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
    const label = name.trim().slice(0, 200) || erpId.slice(0, 200);
    return { id: erpId.slice(0, 128), name: label, ...(url && { url }) };
}

// The approvals service answers 400 to an inconsistent picture; send only detail that passes its rules, never fail the request.
function overdueDetail(
    facts: CreditFacts,
    currentDebt: number,
): Pick<CreditApprovalBody['credit'], 'overdueDocuments'> & { overdueAmount: number } {
    const rawKopecks = Math.max(0, facts.overdueAmountKopecks ?? 0);
    const debtKopecks = Math.round(currentDebt * 100);
    const amountKopecks = Math.min(rawKopecks, debtKopecks);
    if (amountKopecks <= 0 || rawKopecks > debtKopecks)
        return { overdueAmount: kopecksToDecimal(amountKopecks) };
    const documents = (facts.overdueDocuments ?? []).map(d => ({
        number: d.number.slice(0, 64),
        date: d.date,
        dueDate: d.dueDate,
        daysOverdue: d.daysOverdue,
        amount: kopecksToDecimal(d.amountKopecks),
    }));
    const sum = (facts.overdueDocuments ?? []).reduce((total, d) => total + d.amountKopecks, 0);
    const consistent =
        documents.length >= 1 &&
        documents.length <= 100 &&
        new Set(documents.map(d => d.number)).size === documents.length &&
        documents.every(d => d.daysOverdue >= 1 && d.amount > 0 && d.dueDate >= d.date) &&
        Math.max(...documents.map(d => d.daysOverdue)) === facts.overdueDays &&
        Math.abs(sum - amountKopecks) <= 1;
    return {
        overdueAmount: kopecksToDecimal(amountKopecks),
        ...(consistent && { overdueDocuments: documents }),
    };
}

export function creditSection(facts: CreditFacts): CreditApprovalBody['credit'] {
    const debt = nonNegative(
        rublesToDecimal(facts.creditBalanceRubles + facts.openUnconfirmedRubles),
    );
    const detail = overdueDetail(facts, debt);
    const base = {
        limit: nonNegative(facts.creditLimitRubles),
        currentDebt: debt,
        orderAmount: nonNegative(kopecksToDecimal(facts.orderTotalKopecks)),
        overdueDays: detail.overdueAmount > 0 ? boundedDays(facts.overdueDays) : 0,
        ...(facts.reason && { reason: facts.reason }),
    };
    const triggers = deriveCreditTriggers(base);
    return {
        ...base,
        ...(triggers.length > 0 && { triggers }),
        overdueAmount: detail.overdueAmount,
        ...(triggers.includes('overdue') &&
            detail.overdueDocuments && {
                overdueDocuments: detail.overdueDocuments,
            }),
    };
}

export function buildCreditRequestBody(
    facts: CreditFacts,
    version: number,
    options: CreditBodyOptions,
): CreditApprovalBody {
    const manager = initiatorFor(facts.managerErpId);
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    const documentNumber = documentNumberOf(facts.orderCode) ?? facts.orderCode.slice(0, 100);
    return {
        source: options.sourceId,
        approvalType: CREDIT_APPROVAL_TYPE,
        documentId: facts.orderUuid,
        documentVersion: version,
        initiator: manager,
        documentNumber,
        counterparty: counterpartyPart(
            facts.counterpartyErpId,
            facts.counterpartyName,
            facts.counterpartyId,
            options.managerPublicUrl,
        ),
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        participants: { manager },
        credit: creditSection(facts),
    };
}
