import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { OVER_LIMIT_PLACEMENT_SQL } from './credit-facts.service';
import { CREDIT_APPROVAL_TYPE, loggerCtx } from './types';
import { ExternalApprovalRequestService } from './external-approval-request.service';

const SWEEP_LIMIT = 100;

// Crash recovery: an over-limit placement older than the grace period that never got a request row.
@Injectable()
export class RequestSweepService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requests: ExternalApprovalRequestService,
        private readonly requestContextService: RequestContextService,
    ) {}

    async sweep(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const orders = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT o.id FROM "order" o
              WHERE o.state <> 'Cancelled' AND o."customFieldsUuid" IS NOT NULL
                AND o."updatedAt" < now() - interval '5 minutes'
                AND ${OVER_LIMIT_PLACEMENT_SQL}
                AND NOT EXISTS (SELECT 1 FROM external_approval_request r
                                 WHERE r."orderUuid"::text = o."customFieldsUuid"
                                   AND r."approvalType" = '${CREDIT_APPROVAL_TYPE}')
              ORDER BY o."updatedAt" ASC LIMIT ${SWEEP_LIMIT}`,
        );
        let created = 0;
        for (const order of orders) {
            try {
                if ((await this.requests.ensureRequested(ctx, order.id)) === 'created')
                    created += 1;
            } catch (error) {
                Logger.error(
                    `Approval request for order ${order.id} failed: ${String(error)}`,
                    loggerCtx,
                );
            }
        }
        return created;
    }
}
