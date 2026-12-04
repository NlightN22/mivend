import type { StatusBadgeVariant } from '@mivend/ui-kit';
import type { ReservationTermRequest } from '../api/reservation';
import { AdminApiError } from '../api/client';
import { formatDate } from '../i18n/format';
import { tr } from './lazyLabels';

const ERROR_KEYS: Record<string, string> = {
    APPROVAL_PENDING: 'orderDetail.reservation.approvalPending',
    APPROVAL_NOT_PASSED: 'orderDetail.reservation.approvalNotPassed',
    RESERVATION_TERM_ALREADY_REQUESTED: 'reservationTerm.error.alreadyRequested',
    RESERVATION_TERM_NO_ACTIVE_RESERVATION: 'reservationTerm.error.noReservation',
    RESERVATION_TERM_DATE_NOT_LATER: 'reservationTerm.error.dateNotLater',
    RESERVATION_TERM_TOO_LONG: 'reservationTerm.error.tooLong',
    RESERVATION_TERM_REASON_REQUIRED: 'reservationTerm.extend.incomplete',
    RESERVATION_TERM_NO_ERP_ID: 'reservationTerm.error.noErpId',
    RESERVATION_TERM_NOT_RESENDABLE: 'reservationTerm.error.notResendable',
};

export function reservationErrorMessage(e: unknown, fallback: string): string {
    const key = e instanceof AdminApiError && e.code ? ERROR_KEYS[e.code] : undefined;
    if (key) return tr(key);
    return e instanceof Error ? e.message : fallback;
}

const STATUS_VARIANT: Record<string, StatusBadgeVariant> = {
    submitted: 'warning',
    approved: 'success',
    rejected: 'danger',
    returned: 'warning',
    cancelled: 'neutral',
    failed: 'danger',
};

export interface ReservationTermView {
    title: string;
    status: string;
    variant: StatusBadgeVariant;
    // Why nothing changed, translated by the stored code.
    problem: string | null;
    // The approver's comment or the service's own text, shown as data.
    detail: string | null;
    canResend: boolean;
}

export function reservationTermView(request: ReservationTermRequest): ReservationTermView {
    const notApplied =
        request.status === 'approved' &&
        !!request.applyOutcome &&
        request.applyOutcome !== 'applied';
    return {
        title:
            request.kind === 'extend' && request.targetExpiresAt
                ? tr('reservationTerm.card.extension', {
                      date: formatDate(request.targetExpiresAt as string),
                      days: request.totalDays,
                  })
                : tr('reservationTerm.card.confirmation', { days: request.requestedDays }),
        status: tr(`reservationTerm.status.${request.status}`),
        variant: STATUS_VARIANT[request.status] ?? 'neutral',
        problem: notApplied
            ? tr(`reservationTerm.notApplied.${request.applyOutcome}`)
            : request.status === 'failed'
              ? tr(`reservationTerm.failure.${request.failureCode ?? 'delivery'}`)
              : null,
        detail: request.statusReason ?? null,
        canResend: request.status === 'failed' && request.failureCode !== 'total-above-cap',
    };
}
