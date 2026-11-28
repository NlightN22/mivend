import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, OrderPlacedEvent } from '@vendure/core';
import { subscribeAndLog } from 'shared';

import { ExternalApprovalRequestService } from './external-approval-request.service';
import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from './types';
import type { ExternalApprovalsOptions } from './types';

// After the placement committed: the stored placement flag decides, and the listener only writes an outbox row.
@Injectable()
export class OrderPlacedApprovalListener implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly requests: ExternalApprovalRequestService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            OrderPlacedEvent,
            async event => {
                await this.requests.ensureRequested(event.ctx, event.order.id);
            },
            loggerCtx,
        );
    }
}
