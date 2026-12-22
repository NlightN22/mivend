import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { RebateAccrualReportNoticeService } from './rebate-accrual-report-notice.service';
import type { RebateOptions } from './rebate-accrual.scheduled-task';

// After the accrual pass of the day; the 3 working days of the agreement terms are met by sending as soon as the month is booked.
export function createRebateReportNoticeTask(options: RebateOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'rebate-accrual-report-notice',
        description:
            'Daily: tells each partner what its published rebate agreements accrued in the last ended month, once per agreement and month (central only; off until the notification type is enabled).',
        schedule: '0 30 7 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const today = new Date().toISOString().slice(0, 10);
            const result = await injector.get(RebateAccrualReportNoticeService).run(ctx, today);
            Logger.verbose(`Rebate report notices: ${JSON.stringify(result)}`, 'Rebate');
            return { ...result };
        },
    });
}
