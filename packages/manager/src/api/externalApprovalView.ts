import type { StatusBadgeVariant } from '@mivend/ui-kit';

export type ApprovalState =
    | 'NOT_REQUIRED'
    | 'AWAITING_APPROVAL'
    | 'NEEDS_MANAGER_DECISION'
    | 'APPROVED';

// Mirrors APPROVAL_REASON_CODES in `shared` (a runtime import would pull the server package into the bundle).
const APPROVAL_REASON_CODES: readonly string[] = [
    'REQUEST_FAILED',
    'APPROVAL_REJECTED',
    'APPROVAL_RETURNED',
    'APPROVAL_CANCELLED',
    'PRICE_BELOW_FLOOR',
    'FLOOR_PRODUCT_WITHOUT_ERP_ID',
    'FLOOR_NO_MANAGER',
    'CREDIT_NO_MANAGER',
    'DISCOUNT_ABOVE_LIMIT',
    'DISCOUNT_PRODUCT_WITHOUT_ERP_ID',
    'DISCOUNT_NO_MANAGER',
];

const DISCOUNT_REASON_CODES: readonly string[] = [
    'DISCOUNT_ABOVE_LIMIT',
    'DISCOUNT_PRODUCT_WITHOUT_ERP_ID',
    'DISCOUNT_NO_MANAGER',
];

const FLOOR_REASON_CODES: readonly string[] = [
    'PRICE_BELOW_FLOOR',
    'FLOOR_PRODUCT_WITHOUT_ERP_ID',
    'FLOOR_NO_MANAGER',
];

const STATES: readonly string[] = [
    'NOT_REQUIRED',
    'AWAITING_APPROVAL',
    'NEEDS_MANAGER_DECISION',
    'APPROVED',
];
const PROBLEM_KINDS: readonly string[] = [
    'FAILED_REQUEST',
    'WAITING_TOO_LONG',
    'NEEDS_MANAGER_DECISION',
];

export function isApprovalCardVisible(state: string | null | undefined): boolean {
    return !!state && state !== 'NOT_REQUIRED' && STATES.includes(state);
}

export function approvalStateVariant(state: string): StatusBadgeVariant {
    if (state === 'APPROVED') return 'success';
    if (state === 'NEEDS_MANAGER_DECISION') return 'danger';
    return 'warning';
}

export function approvalStateLabelKey(state: string): string {
    return `externalApprovals.state.${STATES.includes(state) ? state : 'UNKNOWN'}`;
}

export function approvalProblemLabelKey(kind: string): string {
    return `externalApprovals.problem.${PROBLEM_KINDS.includes(kind) ? kind : 'UNKNOWN'}`;
}

export function approvalProblemVariant(kind: string): StatusBadgeVariant {
    return kind === 'WAITING_TOO_LONG' ? 'warning' : 'danger';
}

export interface ApprovalReasonView {
    key: string | null;
    text: string;
}

// A known code is translated; an unknown one is shown as it is.
export function approvalReasonView(reason: string): ApprovalReasonView {
    return APPROVAL_REASON_CODES.includes(reason)
        ? { key: `externalApprovals.order.reasonCode.${reason}`, text: reason }
        : { key: null, text: reason };
}

export interface ApprovalProblemDetailView {
    reasonKey: string | null;
    reasonText: string | null;
    rest: string;
}

export function approvalProblemDetailView(p: {
    reasonCode?: string | null;
    httpStatus?: number | null;
    detail?: string | null;
}): ApprovalProblemDetailView {
    const reason = p.reasonCode ? approvalReasonView(p.reasonCode) : null;
    const status = p.httpStatus ? `HTTP ${p.httpStatus}` : '';
    return {
        reasonKey: reason?.key ?? null,
        reasonText: reason?.text ?? null,
        rest: [status, p.detail && p.detail !== status ? p.detail : ''].filter(Boolean).join(' · '),
    };
}

export function approvalHintKey(state: string): string {
    return `externalApprovals.order.hint.${state}`;
}

// The order detail carries no approval type; the floor reason codes only occur for the price-below-floor approval.
export function isFloorApprovalReason(reason: string | null | undefined): boolean {
    return !!reason && FLOOR_REASON_CODES.includes(reason);
}

export function isDiscountApprovalReason(reason: string | null | undefined): boolean {
    return !!reason && DISCOUNT_REASON_CODES.includes(reason);
}

const RETRIED_CLIENT_STATUSES = [401, 408, 425, 429];

// A 4xx the service answered to the body itself (not an auth or rate problem): the text after the status is its message.
export function rejectedRequestReason(detail: string | null | undefined): string | null {
    const match = /^HTTP (4\d\d)\s*(.*)$/.exec(detail ?? '');
    if (!match || RETRIED_CLIENT_STATUSES.includes(Number(match[1]))) return null;
    return match[2] || `HTTP ${match[1]}`;
}
