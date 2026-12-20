import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { ContractCloserService, loggerCtx } from './contract-closer.service';

export interface CounterpartyPluginOptions {
    instanceType: 'central' | 'branch';
}

export function createContractCloserTask(options: CounterpartyPluginOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'contract-closer',
        description:
            'Daily: finishes contracts whose term ended without renewal and that have nothing open (central only).',
        schedule: '0 0 5 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const result = await injector.get(ContractCloserService).run(ctx);
            Logger.verbose(`Contract closing pass: ${JSON.stringify(result)}`, loggerCtx);
            return { ...result };
        },
    });
}
