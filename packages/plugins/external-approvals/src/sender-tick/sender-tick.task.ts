import { ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import type { ExternalApprovalsOptions } from '../types';
import { ApprovalDueProbeService } from './approval-due-probe.service';
import { runSenderGroup, SENDER_GROUPS } from './sender-runners';

export const SENDER_TICK_EVERY_MS = 15_000;

export function createSenderTickTask(options: ExternalApprovalsOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'external-approvals-senders',
        description:
            'Sends every queued approval request, cancel and task to the external service; does nothing when none is due (central only).',
        schedule: cronEveryMs(SENDER_TICK_EVERY_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            if (!(await injector.get(ApprovalDueProbeService).hasDue(new Date()))) {
                return { idle: true };
            }
            const settled = await Promise.allSettled(
                SENDER_GROUPS.map(group => runSenderGroup(injector, group.senders)),
            );
            const failed = settled.flatMap((result, index) =>
                result.status === 'rejected'
                    ? [`${SENDER_GROUPS[index]!.id}: ${String(result.reason)}`]
                    : [],
            );
            if (failed.length > 0) throw new Error(`Sender groups failed: ${failed.join('; ')}`);
            return { idle: false };
        },
    });
}
