import { RequestContextService, ScheduledTask } from '@vendure/core';
import { cronEveryMs } from 'shared';

import { ContractFileSyncService } from './contract-file-sync.service';
import type { ErpIntegrationPluginOptions } from './types';

const CONTRACT_FILE_RECOVERY_INTERVAL_MS = 10 * 60_000;

export function createContractFileRecoveryTask(
    options: ErpIntegrationPluginOptions,
): ScheduledTask {
    return new ScheduledTask({
        id: 'erp-integration-contract-file-recovery',
        description: 'Retries contract scans whose download got stuck (central hub only).',
        schedule: cronEveryMs(CONTRACT_FILE_RECOVERY_INTERVAL_MS),
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central') return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            return { requeued: await injector.get(ContractFileSyncService).requeueStale(ctx) };
        },
    });
}
