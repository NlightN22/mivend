import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { loggerCtx } from './commitment-notices';
import { CommitmentShortfallService } from './commitment-shortfall.service';

export interface CommitmentTrackingOptions {
    instanceType: 'central' | 'branch';
}

export function createCommitmentShortfallTask(options: CommitmentTrackingOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'commitment-shortfall',
        description:
            'Daily: judges each live contract commitment against its linear plan and reminds the manager and the client of a shortfall (central only).',
        schedule: '0 30 5 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const result = await injector.get(CommitmentShortfallService).run(ctx);
            Logger.verbose(`Commitment shortfall pass: ${JSON.stringify(result)}`, loggerCtx);
            return { ...result };
        },
    });
}
