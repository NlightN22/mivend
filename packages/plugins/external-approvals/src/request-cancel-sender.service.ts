import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';

import { ApprovalsClient } from './approvals.client';
import { ApprovalsClientError } from './approvals-errors';
import { mapCancelResponse, planCancel } from './cancel-plan';
import type { CancelOutcome, ClaimedCancel } from './cancel-plan';
import { SqlRequestCancelStore } from './request-cancel.store';
import { loggerCtx } from './types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

@Injectable()
export class RequestCancelSenderService {
    constructor(
        private readonly client: ApprovalsClient,
        private readonly store: SqlRequestCancelStore,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ cancelClaimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.store.claimDue(ctx, new Date(), BATCH_SIZE, LEASE_MS);
        for (const row of rows) {
            const plan = planCancel(row, await this.send(row), new Date());
            if (plan.error && !plan.done) {
                Logger.warn(`Cancel of approval ${row.approvalId}: ${plan.error}`, loggerCtx);
            }
            await this.store.record(ctx, row, plan);
        }
        return { cancelClaimed: rows.length };
    }

    private async send(row: ClaimedCancel): Promise<CancelOutcome> {
        try {
            const response = await this.client.cancelApproval(
                row.approvalId,
                row.cancelReason,
                row.cancelKey,
            );
            return mapCancelResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while cancelling';
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }
}
