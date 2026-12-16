import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { CounterpartyCreditFactsChangedEvent } from '@mivend/plugin-counterparty';
import { OrderRecomputeHookRegistry } from '@mivend/plugin-reservation';
import { EventBus, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, subscribeAndLog } from 'shared';

import { RESWEEP_HOLD_CODES } from '../approval-holds';
import { ExternalApprovalRequestService } from '../external-approval-request.service';
import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { ApprovalCauseReevaluationService } from './approval-cause-reevaluation.service';

// Fact changes re-judge the open approvals of the counterparty after commit; the staff recompute action does the same for one order.
@Injectable()
export class ApprovalCauseListener implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly connection: TransactionalConnection,
        private readonly causes: ApprovalCauseReevaluationService,
        private readonly requests: ExternalApprovalRequestService,
        private readonly recompute: OrderRecomputeHookRegistry,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            CounterpartyCreditFactsChangedEvent,
            async event => {
                await this.causes.reevaluateCounterparty(event.ctx, event.erpId);
            },
            loggerCtx,
        );
        this.recompute.register((ctx, orderId) => this.recomputeOrder(ctx, Number(orderId)));
    }

    private async recomputeOrder(ctx: RequestContext, orderId: number): Promise<void> {
        await this.causes.reevaluateOrder(ctx, orderId);
        const [held] = await ctxQuery<Array<{ reason: string | null }>>(
            this.connection,
            ctx,
            `SELECT "customFieldsApprovalreason" AS reason FROM "order"
              WHERE id = $1 AND "customFieldsApprovalstate" = 'NEEDS_MANAGER_DECISION'`,
            [orderId],
        );
        if (held?.reason && (RESWEEP_HOLD_CODES as readonly string[]).includes(held.reason)) {
            await this.requests.ensureRequested(ctx, orderId);
        }
    }
}
