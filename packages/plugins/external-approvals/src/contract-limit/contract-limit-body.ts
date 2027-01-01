import { boundedDays, nonNegative } from '../credit-request-body';
import type { EquipmentField } from '../equipment/equipment-field';
import { justificationWithEquipment } from '../equipment/equipment-note';
import {
    contractUrlFor,
    customerUrlFor,
    linksField,
    type LinkKind,
    type RequestLink,
} from '../request-links';
import type { UserRef } from '../types';

export const CONTRACT_CREDIT_CHANGE_APPROVAL_TYPE = 'contract.credit-change';

export interface CreditQuality {
    currentDebt: number;
    overdueAmount: number;
    overdueCount: number;
    oldestOverdueDays: number;
    turnover12m: number;
    averageCheck: number;
    onTimePaymentShare: number | null;
    averagePaymentDelayDays: number | null;
}

export interface LimitChangeLineFact {
    level: 'counterparty' | 'contract';
    subjectId: string;
    name: string;
    contractId?: number | null;
    currentLimit: number;
    requestedLimit: number;
    currentDebtDays: number;
    requestedDebtDays: number;
}

export interface ContractLimitFacts {
    requestUuid: string;
    number: string;
    version: number;
    counterpartyId: number;
    counterpartyErpId: string;
    counterpartyName: string;
    currency: string;
    lines: LimitChangeLineFact[];
    quality: CreditQuality;
    justification: string;
    equipmentNote?: string;
    equipment?: EquipmentField;
    initiatorErpId: string;
    managerErpId: string | null;
}

export interface ContractLimitBody {
    source: string;
    approvalType: typeof CONTRACT_CREDIT_CHANGE_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    links?: RequestLink[];
    participants?: { manager: UserRef };
    contractCreditChange: {
        customer: { id: string; name: string; url?: string };
        limitChanges: Array<Omit<LimitChangeLineFact, 'contractId'> & { url?: string }>;
        creditQuality: CreditQuality;
        justification: string;
        equipment?: EquipmentField;
    };
}

// The contract's page for a contract line, the customer's for the derived counterparty line (and a contract without an id).
function lineLink(
    base: string | undefined,
    line: LimitChangeLineFact,
    customerUrl: string | undefined,
): { url?: string } {
    const url =
        line.level === 'counterparty'
            ? customerUrl
            : line.contractId
              ? contractUrlFor(base, line.contractId)
              : customerUrl;
    return url ? { url } : {};
}

// Routing is decided by the approvals service (larger-of rule); nothing here predicts approvers.
export function buildContractLimitBody(
    facts: ContractLimitFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): ContractLimitBody {
    const documentUrl = customerUrlFor(options.managerPublicUrl, facts.counterpartyId);
    const q = facts.quality;
    return {
        source: options.sourceId,
        approvalType: CONTRACT_CREDIT_CHANGE_APPROVAL_TYPE,
        documentId: facts.requestUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...linksField([
            ['counterparty', documentUrl],
            ...facts.lines.map((l): [LinkKind, string | undefined] => [
                'contract',
                l.contractId ? contractUrlFor(options.managerPublicUrl, l.contractId) : undefined,
            ]),
        ]),
        ...(facts.managerErpId && {
            participants: { manager: { system: 'erp' as const, id: facts.managerErpId } },
        }),
        contractCreditChange: {
            customer: {
                id: facts.counterpartyErpId.slice(0, 128),
                name: facts.counterpartyName.slice(0, 200) || facts.counterpartyErpId.slice(0, 200),
                ...(documentUrl && { url: documentUrl }),
            },
            limitChanges: facts.lines.map(l => ({
                ...lineLink(options.managerPublicUrl, l, documentUrl),
                level: l.level,
                subjectId: l.subjectId.slice(0, 128),
                name: l.name.slice(0, 200) || l.subjectId.slice(0, 200),
                currentLimit: nonNegative(l.currentLimit),
                requestedLimit: nonNegative(l.requestedLimit),
                currentDebtDays: boundedDays(l.currentDebtDays),
                requestedDebtDays: boundedDays(l.requestedDebtDays),
            })),
            creditQuality: {
                currentDebt: nonNegative(q.currentDebt),
                overdueAmount: nonNegative(q.overdueAmount),
                overdueCount: Math.max(0, Math.round(q.overdueCount)),
                oldestOverdueDays: boundedDays(q.oldestOverdueDays),
                turnover12m: nonNegative(q.turnover12m),
                averageCheck: nonNegative(q.averageCheck),
                onTimePaymentShare: q.onTimePaymentShare,
                averagePaymentDelayDays: q.averagePaymentDelayDays,
            },
            justification: justificationWithEquipment(
                facts.equipmentNote ?? '',
                facts.justification,
            ),
            ...(facts.equipment && { equipment: facts.equipment }),
        },
    };
}
