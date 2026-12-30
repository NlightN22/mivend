import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { ContractAutoRenewService } from './contract-auto-renew.service';
import type { CounterpartyPluginOptions } from './contract-closer.scheduled-task';

export function createContractAutoRenewTask(options: CounterpartyPluginOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'contract-auto-renew',
        description:
            'Daily: extends contracts with auto-renewal by one term once the refusal notice date has passed (central only).',
        schedule: '0 30 4 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const result = await injector.get(ContractAutoRenewService).run(ctx);
            Logger.verbose(
                `Contract auto-renewal pass: ${JSON.stringify(result)}`,
                'ContractAutoRenew',
            );
            return { ...result };
        },
    });
}
