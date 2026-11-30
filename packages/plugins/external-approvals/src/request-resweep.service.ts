import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { RESWEEP_HOLD_CODES } from './approval-holds';
import { ExternalApprovalRequestService } from './external-approval-request.service';
import { loggerCtx } from './types';

export const RESWEEP_LIMIT = 100;
export const RESEND_COOLDOWN_MINUTES = 30;
// Per order and kind: failed versions after which only an order edit resends.
export const RESEND_MAX_FAILED_VERSIONS = 5;

@Injectable()
export class RequestResweepService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requests: ExternalApprovalRequestService,
        private readonly requestContextService: RequestContextService,
    ) {}

    // The newest request of a kind ended failed: once the outage is over the order gets the next version.
    async resendFailed(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."customFieldsErporderid" IS NULL
                AND o."customFieldsApprovalstate" = 'NEEDS_MANAGER_DECISION'
                AND o."customFieldsApprovalreason" = 'REQUEST_FAILED'
                AND EXISTS (
                  SELECT 1 FROM external_approval_request r
                   WHERE r."orderId" = o.id AND r.status = 'failed' AND r."cancelKey" IS NULL
                     AND r."updatedAt" < now() - make_interval(mins => $1)
                     AND r.version = (SELECT max(m.version) FROM external_approval_request m
                                       WHERE m."orderId" = r."orderId" AND m."approvalType" = r."approvalType")
                     AND (SELECT count(*) FROM external_approval_request f
                           WHERE f."orderId" = r."orderId" AND f."approvalType" = r."approvalType"
                             AND f.status = 'failed') < $2)
              ORDER BY o."updatedAt" ASC`,
            [RESEND_COOLDOWN_MINUTES, RESEND_MAX_FAILED_VERSIONS],
            RESWEEP_LIMIT,
        );
        return this.ensureEach(
            ctx,
            rows.map(r => r.id),
        );
    }

    // Holds that clear without an order edit are checked again; a hold that still applies is left untouched.
    async reevaluateHeld(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."customFieldsErporderid" IS NULL
                AND o."customFieldsApprovalstate" = 'NEEDS_MANAGER_DECISION'
                AND o."customFieldsApprovalreason" = ANY($1)
              ORDER BY o."updatedAt" ASC`,
            [RESWEEP_HOLD_CODES],
            RESWEEP_LIMIT,
        );
        return this.ensureEach(
            ctx,
            rows.map(r => r.id),
        );
    }

    private async ensureEach(ctx: RequestContext, ids: number[]): Promise<number> {
        let created = 0;
        for (const id of ids) {
            try {
                if ((await this.requests.ensureRequested(ctx, id)) === 'created') created += 1;
            } catch (error) {
                Logger.error(
                    `Approval re-request for order ${id} failed: ${String(error)}`,
                    loggerCtx,
                );
            }
        }
        return created;
    }
}
