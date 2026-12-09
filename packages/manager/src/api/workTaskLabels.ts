import type { DashboardWorkTasksQuery } from './generated/graphql';

export type WorkTask = DashboardWorkTasksQuery['myWorkTasks']['items'][number];

const KIND_LABEL_KEYS: Record<string, string> = {
    'credit.limit-exceeded': 'creditLimitExceeded',
    'credit.term-extension': 'creditTermExtension',
    'price.below-floor': 'priceBelowFloor',
    'discount.above-limit': 'discountAboveLimit',
    'discount.grant': 'discountGrant',
    'reservation.extension': 'reservationExtension',
    'sales-plan.approval': 'salesPlanApproval',
    'sales-plan.cancellation': 'salesPlanCancellation',
    'slice-set.approval': 'sliceSetApproval',
    'territory.transfer': 'territoryTransfer',
    'territory.product-transfer': 'territoryProductTransfer',
};

export function workKindLabelKey(kind: string): string | null {
    return Object.prototype.hasOwnProperty.call(KIND_LABEL_KEYS, kind)
        ? `dashboardParts.approvalKind.${KIND_LABEL_KEYS[kind]}`
        : null;
}

// The translated kind label (the kind code as it is when unknown), then the document number, then the counterparty.
export function describeWorkTask(
    task: Pick<WorkTask, 'approvalType' | 'title' | 'documentNumber' | 'counterparty'>,
    translate: (key: string) => string,
): string {
    const key = workKindLabelKey(task.approvalType);
    const label = key ? translate(key) : task.approvalType || task.title;
    return [label, task.documentNumber, task.counterparty].filter(Boolean).join(' · ');
}
