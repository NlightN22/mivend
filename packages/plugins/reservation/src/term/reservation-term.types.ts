export type ReservationTermKind = 'confirm' | 'extend';

export type ReservationTermStatus =
    | 'submitted'
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'failed';

// Why a request that could not be decided failed; only 'delivery' and 'rejected-body' may be resent.
export type ReservationTermFailureCode = 'delivery' | 'rejected-body' | 'total-above-cap';

// An approved confirmation kept for the release of another approval the order still waits for.
export const AWAITING_OTHER_APPROVAL = 'awaiting-other-approval';

// What happened to an approved term; every value but 'applied' means nothing was changed.
export type ReservationTermApplyOutcome =
    | 'applied'
    | 'order-cancelled'
    | 'no-active-reservation'
    | 'already-longer'
    | 'date-passed'
    | 'reserve-refused'
    | typeof AWAITING_OTHER_APPROVAL
    | 'withdrawn-by-release';

export const RESERVATION_TERM_ERRORS = {
    open: 'RESERVATION_TERM_ALREADY_REQUESTED',
    noReservation: 'RESERVATION_TERM_NO_ACTIVE_RESERVATION',
    badDate: 'RESERVATION_TERM_DATE_NOT_LATER',
    tooLong: 'RESERVATION_TERM_TOO_LONG',
    reason: 'RESERVATION_TERM_REASON_REQUIRED',
    noErpId: 'RESERVATION_TERM_NO_ERP_ID',
    notResendable: 'RESERVATION_TERM_NOT_RESENDABLE',
} as const;

// The wire bound of the approvals service contract, not a mivend policy.
export const MAX_TOTAL_DAYS = 365;
export const MAX_JUSTIFICATION = 4000;

export interface ReservationTermDraft {
    kind: ReservationTermKind;
    requestedDays: number;
    totalDays: number;
    currentExpiresAt: Date | null;
    targetExpiresAt: Date | null;
    justification: string | null;
}
