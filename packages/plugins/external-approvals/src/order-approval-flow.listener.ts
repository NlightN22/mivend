import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, OrderStateTransitionEvent } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    OrderDeliveryEditedEvent,
    OrderLinesEditedEvent,
    OrderReservedEvent,
    OrderStaffConfirmedEvent,
} from '@mivend/plugin-reservation';
import { subscribeAndLog } from 'shared';

import { OrderApprovalFlowService } from './order-approval-flow.service';
import { OrderEditReevaluationService } from './order-edit-reevaluation.service';
import { OrderApprovalResolvedEvent } from './order-approval-resolved.event';
import { EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from './types';
import type { ExternalApprovalsOptions } from './types';

// Approved: release the held order; a staff confirmation after a failed approval is the manager override.
@Injectable()
export class OrderApprovalFlowListener implements OnApplicationBootstrap {
    constructor(
        private readonly eventBus: EventBus,
        private readonly flow: OrderApprovalFlowService,
        private readonly edits: OrderEditReevaluationService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        subscribeAndLog(
            this.eventBus,
            OrderApprovalResolvedEvent,
            async event => {
                if (event.outcome === 'approved') await this.flow.release(event.ctx, event.orderId);
            },
            loggerCtx,
        );
        const override = async (event: {
            ctx: RequestContext;
            orderId: unknown;
        }): Promise<void> => {
            await this.flow.applyManagerOverride(event.ctx, Number(event.orderId));
        };
        subscribeAndLog(this.eventBus, OrderReservedEvent, override, loggerCtx);
        subscribeAndLog(this.eventBus, OrderStaffConfirmedEvent, override, loggerCtx);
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
