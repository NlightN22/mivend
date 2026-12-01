import type { RequestContext } from '@vendure/core';
import type { ApprovalReasonCode } from 'shared';

import type { ApprovalKind } from './approval-kind';

// A kind that cannot be requested but must not pass: the order waits for the manager to change or cancel it.
export async function collectHolds(
    kinds: readonly ApprovalKind[],
    ctx: RequestContext,
    orderId: number | string,
): Promise<ApprovalReasonCode[]> {
    const holds: ApprovalReasonCode[] = [];
    for (const kind of kinds) {
        const loaded = await kind.load(ctx, orderId);
        if (!loaded.required && loaded.managerDecision) holds.push(loaded.managerDecision.code);
    }
    return holds;
}

// Holds whose cause can disappear without an order edit (a manager assigned, an ERP id received).
export const RESWEEP_HOLD_CODES: readonly ApprovalReasonCode[] = [
    'FLOOR_PRODUCT_WITHOUT_ERP_ID',
    'FLOOR_NO_MANAGER',
    'CREDIT_NO_MANAGER',
    'DISCOUNT_PRODUCT_WITHOUT_ERP_ID',
    'DISCOUNT_NO_MANAGER',
];
