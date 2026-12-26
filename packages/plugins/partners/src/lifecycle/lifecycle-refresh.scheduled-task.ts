import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { LifecycleRefreshService } from './lifecycle-refresh.service';

export interface PartnerLifecycleOptions {
    instanceType: 'central' | 'branch';
    limitReconcileEnabled?: boolean;
}

export function createLifecycleRefreshTask(options: PartnerLifecycleOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'partner-lifecycle-refresh',
        description:
            'Daily: recomputes the commercial relationship state of every partner from purchase activity (central only).',
        schedule: '0 15 5 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const result = await injector.get(LifecycleRefreshService).run(ctx);
            Logger.verbose(
                `Partner lifecycle refresh: ${JSON.stringify(result)}`,
                'PartnerLifecycle',
            );
            return { ...result };
        },
    });
}
