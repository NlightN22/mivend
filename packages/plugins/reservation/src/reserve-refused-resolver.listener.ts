import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, RequestContextService } from '@vendure/core';
import { NotificationService } from '@mivend/plugin-notification';
import { subscribeAndLog } from 'shared';

import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import { OrderReservedEvent } from './reservation.events';
import { loggerCtx } from './types';

// The refusal is over once the order is reserved: the manager's open notification for it is resolved.
@Injectable()
export class ReserveRefusedResolverListener implements OnApplicationBootstrap {
    constructor(
        private eventBus: EventBus,
        private requestContextService: RequestContextService,
        private notifications: NotificationService,
    ) {}

    onApplicationBootstrap(): void {
        subscribeAndLog(
            this.eventBus,
            OrderReservedEvent,
            async event => {
                const ctx = await this.requestContextService.create({ apiType: 'admin' });
                await this.notifications.resolveBySource(
                    ctx,
                    {
                        sourceType: RESERVATION_NOTIFICATION_TYPES.reserveRefused,
                        sourceId: event.orderCode,
                    },
                    'reserved',
                );
            },
            loggerCtx,
        );
    }
}
