import { Logger, RequestContextService, ScheduledTask } from '@vendure/core';

import { ContractLimitReconcileService } from './contract-limit-reconcile.service';

export interface LimitReconcileOptions {
    instanceType: 'central' | 'branch';
    // Off until the owner allows the first revert in the ERP (LIMIT_RECONCILE_ENABLED).
    enabled: boolean;
}

export function createLimitReconcileTask(options: LimitReconcileOptions): ScheduledTask {
    return new ScheduledTask({
        id: 'contract-limit-reconcile',
        description:
            'Every 15 minutes: restores the limit and term mivend intends where the ERP echoed another value, in capped batches (central only, off by default).',
        schedule: '0 */15 * * * *',
        execute: async ({ injector }) => {
            if (options.instanceType !== 'central' || !options.enabled) return { skipped: true };
            const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
            const report = await injector
                .get(ContractLimitReconcileService)
                .run(ctx, { live: true });
            Logger.verbose(
                `Limit reconcile: ${report.contracts.length} contracts, ${report.partners.length} partners${report.capped ? ' (capped)' : ''}`,
                'ContractLimitReconcile',
            );
            return {
                runId: report.runId,
                contracts: report.contracts.length,
                partners: report.partners.length,
            };
        },
    });
}
