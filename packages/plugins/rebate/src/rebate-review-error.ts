export type RebateReviewErrorCode =
    | 'NOT_FOUND'
    | 'STALE'
    | 'ALREADY_CONFIRMED'
    | 'ON_APPROVAL'
    | 'NOTHING_PAYABLE'
    | 'APPROVAL_UNAVAILABLE'
    | 'NO_ERP_ID'
    | 'COMMENT_REQUIRED'
    | 'AMOUNT_INVALID'
    | 'ADJUSTMENT_NEGATIVE'
    | 'ADJUSTMENT_OVER_LIMIT'
    | 'NOT_LATEST'
    | 'BASIS_UNAVAILABLE'
    | 'FACT_UNKNOWN'
    | 'NOT_REJECTED'
    | 'NOTHING_SENT'
    | 'EXCHANGE_UNAVAILABLE'
    | 'RECIPIENT_LEFT_PARTNER'
    | 'OVERDUE_DEBT'
    | 'RECIPIENT_NO_CONTRACT'
    | 'RECOVERY_FIXED';

export class RebateReviewError extends Error {
    constructor(readonly code: RebateReviewErrorCode) {
        super(code);
    }
}
