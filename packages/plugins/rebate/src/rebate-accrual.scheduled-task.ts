import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { RebateAccrualRunService } from './rebate-accrual-run.service';
import { RebateProgramAutoJoinService } from './rebate-program-auto-join.service';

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

// Daily: a return of settled goods is withheld by a recovery within a day (owner 2026-12-22: automatic), not at the next accrual pass.
export function createRebateSettlementTask(options: RebateOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'rebate-settlement',
        description:
            'Daily: creates the due settlements and the recoveries of returns of settled goods, and sends the unsent ones (central only).',
        schedule: '0 0 7 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const today = new Date().toISOString().slice(0, 10);
            const settlements = await injector.get(RebateAccrualRunService).settleAll(ctx, today);
            Logger.verbose(`Rebate settlement pass: ${settlements}`, 'Rebate');
            return { settlements };
        },
    });
}

export function createRebateAutoJoinTask(options: RebateOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'rebate-program-auto-join',
        description:
            'Daily: joins the partners matching the rules of programs that allow automatic joining (central only).',
        schedule: '0 30 5 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const today = new Date().toISOString().slice(0, 10);
            const result = await injector.get(RebateProgramAutoJoinService).run(ctx, today);
            Logger.verbose(`Rebate automatic joining: ${JSON.stringify(result)}`, 'Rebate');
            if (result.failed > 0)
                throw new Error(`Automatic joining failed for ${result.failed} partners`);
            return { ...result };
        },
    });
}
