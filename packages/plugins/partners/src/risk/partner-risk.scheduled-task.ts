import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { PartnerRiskService } from './partner-risk.service';

export function createPartnerRiskTask(options: {
    instanceType: 'central' | 'branch';
}): ScheduledTask {
    return new ScheduledTask({
        id: 'partner-risk-maintenance',
        description:
            'Daily: ends expired risk raises (back to the calculated level) and recalculates the calculated level (central only).',
        schedule: '0 30 4 * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const service = injector.get(PartnerRiskService);
            const recalculated = await service.recalculateAll(ctx);
            const expired = await service.expireDue(ctx);
            Logger.verbose(
                `Partner risk: ${expired} expired, ${recalculated} recalculated`,
                'PartnerRisk',
            );
            return { expired, recalculated };
        },
    });
}
