import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';

import { ApprovalsClient } from './approvals.client';
import { ApprovalsClientError } from './approvals-errors';
import { planOutcome } from './outcome-plan';
import type { ClaimedRequest } from './outcome-plan';
import { SqlRequestOutbox } from './request-outbox.store';
import { mapResponse } from './response-mapping';
import type { ApprovalsOutcome } from './response-mapping';
import { loggerCtx } from './types';

const BATCH_SIZE = 10;
const LEASE_MS = 5 * 60_000;

@Injectable()
export class RequestSenderService {
    constructor(
        private readonly client: ApprovalsClient,
        private readonly outbox: SqlRequestOutbox,
        private readonly requestContextService: RequestContextService,
    ) {}

    async processDue(): Promise<{ claimed: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await this.outbox.claimDue(ctx, new Date(), BATCH_SIZE, LEASE_MS);
        for (const row of rows) {
            const outcome = await this.send(row);
            const plan = planOutcome(row, outcome, new Date());
            await this.outbox.record(ctx, row, plan);
            if (plan.status === 'failed') this.reportFailure(row, plan.httpStatus, plan.lastError);
        }
        return { claimed: rows.length };
    }

    private reportFailure(
        row: ClaimedRequest,
        httpStatus: number | null,
        error: string | null,
    ): void {
        Logger.error(
            JSON.stringify({
                event: 'approval-request-failed',
                requestNumber: row.number,
                approvalType: row.approvalType,
                orderUuid: row.orderUuid,
                httpStatus,
                error,
            }),
            loggerCtx,
        );
    }

    private async send(row: ClaimedRequest): Promise<ApprovalsOutcome> {
        try {
            const response = await this.client.createApproval(row.requestBody, row.idempotencyKey);
            return mapResponse(response.status, response.body);
        } catch (error) {
            const text =
                error instanceof ApprovalsClientError
                    ? `${error.kind}: ${error.message}`
                    : 'unexpected error while sending';
            Logger.warn(`Approval request ${row.idempotencyKey} not delivered: ${text}`, loggerCtx);
            return { kind: 'retry', httpStatus: null, error: text };
        }
    }
}
