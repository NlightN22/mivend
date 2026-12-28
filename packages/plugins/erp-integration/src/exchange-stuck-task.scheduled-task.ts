import { RequestContextService, ScheduledTask } from '@vendure/core';
import { ExchangeStuckTaskService } from '@mivend/plugin-external-approvals';
import { cronEveryMs } from 'shared';

import { ExchangeAttentionRuleService } from './exchange-attention-rule.service';
import { stuckFacts } from './exchange-stuck-facts';
import { IntegrationInboxHealthService } from './integration-inbox-health.service';
import { IntegrationOutboxHealthService } from './integration-outbox-health.service';
import type { ErpIntegrationPluginOptions } from './types';

const EVERY_MS = 10 * 60_000;

// Central hub only: one task per episode of stuck rows of a type, closed when none remain (#525).
export function createExchangeStuckTaskTask(options: ErpIntegrationPluginOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'erp-integration-exchange-stuck-task',
        description: 'Reports stuck integration outbox and inbox rows to the task service.',
        schedule: cronEveryMs(EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const [outbox, inbox, rules] = await Promise.all([
                injector.get(IntegrationOutboxHealthService).getHealthByEventType(ctx),
                injector.get(IntegrationInboxHealthService).getBacklogByStream(ctx),
                injector.get(ExchangeAttentionRuleService).rules(ctx),
            ]);
            return injector
                .get(ExchangeStuckTaskService)
                .reconcile(
                    stuckFacts(outbox, inbox, new Date(), rules.inbox.pendingOlderThanMinutes),
                );
        },
    });
}
