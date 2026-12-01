import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, OrderStateTransitionEvent } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    OrderDeliveryEditedEvent,
    OrderLinesEditedEvent,
    SoftReservationService,
} from '@mivend/plugin-reservation';
import { subscribeAndLog } from 'shared';

import { OrderApprovalFlowService } from './order-approval-flow.service';
import { OrderEditReevaluationService } from './order-edit-reevaluation.service';
import { OrderApprovalResolvedEvent } from './order-approval-resolved.event';
import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from './types';
import type { ExternalApprovalsOptions } from './types';

// Approved: release the held order. A failed approval is never overridden: the manager edits or cancels the order.
@Injectable()
export class OrderApprovalFlowListener implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly flow: OrderApprovalFlowService,
        private readonly edits: OrderEditReevaluationService,
        private readonly softReservations: SoftReservationService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            OrderApprovalResolvedEvent,
            async event => {
                if (event.outcome === 'approved') {
                    await this.flow.release(event.ctx, event.orderId);
                } else {
                    await this.softReservations.releaseSoftReservations(event.ctx, event.orderId);
                }
            },
            loggerCtx,
        );
        const edited = async (event: { ctx: RequestContext; orderId: unknown }): Promise<void> => {
            await this.edits.reevaluate(event.ctx, Number(event.orderId));
        };
        subscribeAndLog(this.eventBus, OrderLinesEditedEvent, edited, loggerCtx);
        subscribeAndLog(this.eventBus, OrderDeliveryEditedEvent, edited, loggerCtx);
        subscribeAndLog(
            this.eventBus,
            OrderStateTransitionEvent,
            async event => {
                if (event.toState === 'Cancelled') {
                    await this.flow.applyCancelled(event.ctx, Number(event.order.id));
                }
            },
            loggerCtx,
        );
    }
}
