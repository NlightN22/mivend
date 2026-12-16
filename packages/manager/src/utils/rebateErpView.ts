import type { StatusBadgeVariant } from '@mivend/ui-kit';

export const ERP_STATE_VARIANT: Record<string, StatusBadgeVariant> = {
    notSent: 'neutral',
    blocked: 'warning',
    sent: 'info',
    accepted: 'info',
    posted: 'success',
    rejected: 'danger',
};

export const ERP_ANOMALY_VARIANT: Record<string, StatusBadgeVariant> = {
    unanswered: 'warning',
    rejected: 'danger',
    versionMismatch: 'danger',
    amountChanged: 'warning',
    duplicate: 'danger',
};
