import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { TradingPointRequestSenderService } from './trading-point-request-sender.service';
import { TradingPointApprovalRequestService } from './trading-point-request.service';

export function createTradingPointApprovalTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-trading-point',
        description:
            'Sends trading point change approval requests and cancellations (central only).',
        schedule: cronEveryMs(60_000),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const { queued } = await injector
                .get(TradingPointApprovalRequestService)
                .sweep(ctx)
                .catch(error => {
                    Logger.error(`Trading point sweep failed: ${String(error)}`, loggerCtx);
                    return { queued: 0 };
                });
            const sent = await injector.get(TradingPointRequestSenderService).processDue();
            return { queued, ...sent };
        },
    });
}
