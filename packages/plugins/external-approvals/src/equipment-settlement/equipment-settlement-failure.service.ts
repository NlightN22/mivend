import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { EquipmentSettlementApplyService } from '@mivend/plugin-documents';

import { isRejectedBodyStatus } from '../response-mapping';
import { loggerCtx } from '../types';
import { EQUIPMENT_SETTLEMENT_TYPE } from './equipment-settlement-body';

const isSuccessStatus = (status: number): boolean => status >= 200 && status < 300;

// Work refused the body or answered a success we cannot use: it holds no live approval, so the act may end locally.
// A retry-budget failure (5xx, timeout) is not terminal: Work may have accepted the request.
export function isTerminalFailure(status: string, httpStatus: number | null): boolean {
    return (
        status === 'failed' &&
        httpStatus !== null &&
        (isRejectedBodyStatus(httpStatus) || isSuccessStatus(httpStatus))
    );
}

export const isEquipmentSettlementBody = (body: Record<string, unknown>): boolean =>
    body.approvalType === EQUIPMENT_SETTLEMENT_TYPE;

@Injectable()
export class EquipmentSettlementFailureService {
    constructor(private readonly settlement: EquipmentSettlementApplyService) {}

    // Called by the sender under the request lock; the annex lock follows inside applyResult, as in the result handler.
    // A not-required answer (httpStatus 2xx) is only alarmed: Work never answers it for this kind, the act stays for a manual withdraw.
    async onFailed(
        ctx: RequestContext,
        documentUuid: string,
        httpStatus: number | null,
        lastError: string | null,
    ): Promise<'cancelled' | 'kept'> {
        if (httpStatus === null || !isRejectedBodyStatus(httpStatus)) {
            Logger.error(
                `Settlement request of ${documentUuid} failed and the act stays pending: ${lastError}`,
                loggerCtx,
            );
            return 'kept';
        }
        const applied = await this.settlement.applyResult(ctx, documentUuid, 'cancelled');
        Logger.warn(
            `Settlement act ${documentUuid} cancelled, Work refused the request: ${lastError}`,
            loggerCtx,
        );
        return applied.kind === 'cancelled' ? 'cancelled' : 'kept';
    }
}
