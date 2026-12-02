import type { OverdueDocumentFact } from '@mivend/plugin-deferred-payment';

import type { ResultConsumerOptions } from './result-consumer-config';

export const EXTERNAL_APPROVALS_OPTIONS = Symbol('EXTERNAL_APPROVALS_OPTIONS');

export const CREDIT_APPROVAL_TYPE = 'credit.limit-exceeded';
export const FLOOR_APPROVAL_TYPE = 'price.below-floor';
export const DISCOUNT_APPROVAL_TYPE = 'discount.above-limit';

export interface ExternalApprovalsOptions {
    instanceType: 'central' | 'branch';
    baseUrl?: string;
    apiKey?: string;
    apiKeyFile?: string;
    sourceId?: string;
    managerPublicUrl?: string;
    requestTimeoutMs?: number;
    resultConsumer?: ResultConsumerOptions;
}

export const DEFAULT_SOURCE_ID = 'mivend';
export const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
export const loggerCtx = 'ExternalApprovals';

export interface UserRef {
    system: 'erp';
    id: string;
}

export interface CreditApprovalBody {
    source: string;
    approvalType: typeof CREDIT_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentNumber?: string;
    counterparty: { id: string; name: string; url?: string };
    currency: string;
    documentUrl?: string;
    participants: { manager: UserRef };
    credit: {
        limit: number;
        currentDebt: number;
        orderAmount: number;
        overdueDays: number;
        reason?: CreditRequestReason;
        triggers?: CreditTrigger[];
        overdueAmount?: number;
        overdueDocuments?: CreditOverdueDocument[];
    };
}

export type CreditTrigger = 'limit-exceeded' | 'overdue';

export interface CreditOverdueDocument {
    number: string;
    date: string;
    dueDate: string;
    daysOverdue: number;
    amount: number;
}

export type CreditRequestReason = 'prepayment';

export interface CreditFacts {
    orderUuid: string;
    orderCode: string;
    currency: string;
    orderTotalKopecks: number;
    counterpartyId?: number;
    counterpartyErpId: string;
    counterpartyName: string;
    managerErpId: string;
    creditLimitRubles: number;
    creditBalanceRubles: number;
    openUnconfirmedRubles: number;
    overdueDays: number;
    overdueAmountKopecks?: number;
    overdueDocuments?: OverdueDocumentFact[];
    reason?: CreditRequestReason;
}
