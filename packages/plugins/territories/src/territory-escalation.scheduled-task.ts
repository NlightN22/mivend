import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { TerritoryEscalationService } from './territory-escalation.service';

// Each pass is idempotent (a ledger row per counterparty, channel, level and episode), so a missed or repeated run is harmless.
export function createTerritoryEscalationTask(everyMs = 60 * 60_000): ScheduledTask {
    return new ScheduledTask({
        id: 'territory-escalation',
        description:
            'Notifies the department head, then the general director, about counterparties left without a territory too long.',
        schedule: cronEveryMs(everyMs),
        execute: async ({ injector }) => {
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            return { notices: await injector.get(TerritoryEscalationService).run(ctx) };
        },
    });
}
