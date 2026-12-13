import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { RebateAccrualRunService } from './rebate-accrual-run.service';

export interface RebateOptions {
    instanceType: 'central' | 'branch';
}

// Twice a week: the owner wants accrual slices every few days, not daily.
export function createRebateAccrualTask(options: RebateOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'rebate-accrual',
        description:
            'Twice a week: accrues the rebate of every active agreement from the shipped turnover net of returns (central only).',
        schedule: '0 0 6 * * 1,4',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const today = new Date().toISOString().slice(0, 10);
            const runner = injector.get(RebateAccrualRunService);
            const result = {
                ...(await runner.run(ctx, today)),
                settlements: await runner.settleAll(ctx, today),
            };
            Logger.verbose(`Rebate accrual pass: ${JSON.stringify(result)}`, 'Rebate');
            return { ...result };
        },
    });
}
