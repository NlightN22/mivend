import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';

import { APPROVAL_KINDS } from './approval-kind';
import type { ApprovalKind } from './approval-kind';
import { loggerCtx } from './types';
import { ExternalApprovalRequestService } from './external-approval-request.service';

const SWEEP_LIMIT = 100;

// Crash recovery: an order a kind requires older than the grace period that never got a request row of that kind.
@Injectable()
export class RequestSweepService {
    constructor(
        @Inject(APPROVAL_KINDS) private readonly kinds: ApprovalKind[],
        private readonly requests: ExternalApprovalRequestService,
        private readonly requestContextService: RequestContextService,
    ) {}

    async sweep(): Promise<number> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const ids = new Set<number>();
        for (const kind of this.kinds) {
            for (const id of await kind.findUnrequested(ctx, SWEEP_LIMIT)) ids.add(id);
        }
        const orders = [...ids].map(id => ({ id }));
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
