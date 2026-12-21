import { Inject, Injectable, Logger } from '@nestjs/common';
import {
    ContractCloserService,
    ContractSettingsService,
    localIsoDay,
} from '@mivend/plugin-counterparty';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    CONTRACT_BLOCKED_KIND,
    CONTRACT_EXPIRY_KIND,
    contractTermLockKey,
} from './contract-term-body';
import { ContractTermFactsService } from './contract-term-facts.service';
import { decideTermTask, mayOpenTask, MAX_NEW_TASKS_PER_RUN } from './contract-term-plan';
import { wantedTask } from './contract-term-state';
import { ContractTermTaskStore } from './contract-term-task.store';

const PAGE = 200;

// Decides under the contract's task lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class ContractTermPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: ContractTermFactsService,
        private readonly store: ContractTermTaskStore,
        private readonly closer: ContractCloserService,
        private readonly settings: ContractSettingsService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(today: string = localIsoDay()): Promise<{ contracts: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const thresholds = await this.settings.reminderDays(ctx);
        const uuids = await this.facts.candidateUuids(
            ctx,
            today,
            thresholds.at(-1) ?? null,
            await this.blockedIds(ctx, today),
        );
        let queued = 0;
        const budget = { newTasks: MAX_NEW_TASKS_PER_RUN };
        const failures: string[] = [];
        for (const uuid of uuids) {
            try {
                queued += await this.reconcile(ctx, uuid, today, thresholds, budget);
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Contract term task planning failed for ${uuid}: ${text}`, loggerCtx);
                failures.push(uuid);
            }
        }
        if (failures.length > 0) {
            throw new Error(
                `Contract term task planning failed for ${failures.length} contract(s)`,
            );
        }
        return { contracts: uuids.length, queued };
    }

    private async blockedIds(ctx: RequestContext, today: string): Promise<number[]> {
        const ids: number[] = [];
        for (;;) {
            const page = await this.closer.blocked(ctx, {
                afterId: ids.at(-1),
                take: PAGE,
                today,
            });
            ids.push(...page.map(row => row.contractId));
            if (page.length < PAGE) return ids;
        }
    }

    private reconcile(
        ctx: RequestContext,
        uuid: string,
        today: string,
        thresholds: number[],
        budget: { newTasks: number },
    ): Promise<number> {
        return withAggregateLock(this.connection, ctx, contractTermLockKey(uuid), async tx => {
            const contract = await this.facts.load(tx, uuid);
            let queued = 0;
            for (const kind of [CONTRACT_EXPIRY_KIND, CONTRACT_BLOCKED_KIND] as const) {
                const wanted = contract ? wantedTask(kind, contract, today, thresholds) : null;
                const open = await this.store.openTask(tx, uuid, kind);
                const sameTerm =
                    !open && wanted
                        ? await this.store.latestOfTerm(tx, uuid, kind, wanted.endDate)
                        : null;
                const decision = decideTermTask(open, sameTerm, wanted);
                if (decision === 'skip') continue;
                if (!open && wanted && !mayOpenTask(kind, wanted.endDate, today, budget)) continue;
                const sourceId = this.options.sourceId ?? DEFAULT_SOURCE_ID;
                if (decision === 'requeue' && open) {
                    await this.store.requeue(tx, open.id);
                } else if (decision === 'close' && open) {
                    if (!(await this.store.close(tx, open, sourceId))) continue;
                } else if (contract && wanted) {
                    const ownerErpId = open?.ownerErpId ?? contract.ownerErpId;
                    if (!ownerErpId) {
                        this.warnOnce(uuid);
                        continue;
                    }
                    await this.store.queue(tx, {
                        open,
                        contract,
                        wanted,
                        ownerErpId,
                        sourceId,
                        managerPublicUrl: this.options.managerPublicUrl,
                    });
                }
                queued += 1;
            }
            return queued;
        });
    }

    private warnOnce(uuid: string): void {
        if (this.warned.has(uuid)) return;
        this.warned.add(uuid);
        Logger.warn(`Contract ${uuid}: no manager for a term task`, loggerCtx);
    }
}
