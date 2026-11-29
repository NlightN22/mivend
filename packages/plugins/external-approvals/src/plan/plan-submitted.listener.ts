import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import { SalesPlanSubmittedEvent } from '@mivend/plugin-sales-planning';
import { subscribeAndLog } from 'shared';

import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { PlanApprovalRequestService } from './plan-approval-request.service';

@Injectable()
export class PlanSubmittedListener implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly requests: PlanApprovalRequestService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            SalesPlanSubmittedEvent,
            async event => {
                await this.requests.ensureRequested(event.ctx, event.versionId);
            },
            loggerCtx,
        );
    }
}
