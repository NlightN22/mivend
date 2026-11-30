import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';
import { TerritoryUnassignedFeedService } from '@mivend/plugin-territories';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildTerritoryTaskBody,
    businessKeyOf,
    contentHash,
    idempotencyKeyOf,
    toTaskItems,
} from './territory-task-body';
import { TERRITORY_TASK_NOTIFICATION_TYPE } from './territory-task-type.registrar';
import { planDepartment } from './territory-task-plan';
import type { EpisodeState } from './territory-task-plan';

export const territoryTaskLockKey = (departmentErpId: string): string =>
    `territory-task:${departmentErpId}`;

const PENDING_COLUMNS = `"pendingBody" = $3, "pendingHash" = $4, "pendingCloses" = $5, "idempotencyKey" = $6,
    "itemsTotal" = $7, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
    "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now()`;

// Decides under the department lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class TerritoryTaskPlannerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly feed: TerritoryUnassignedFeedService,
        private readonly settings: NotificationTypeSettingService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ departments: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        if (!(await this.settings.isEnabled(ctx, TERRITORY_TASK_NOTIFICATION_TYPE))) {
            return { departments: 0, queued: 0 };
        }
        const open = await ctxQueryBounded<{ departmentErpId: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "departmentErpId" FROM external_territory_task_episode WHERE status = 'open'`,
            [],
            50_000,
        );
        const departments = new Set([
            ...(await this.feed.departmentsWithUnassigned(ctx)),
            ...open.map(row => row.departmentErpId),
        ]);
        let queued = 0;
        const failures: string[] = [];
        for (const department of departments) {
            try {
                if (await this.planOne(ctx, department)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(
                    `Territory task planning failed for ${department}: ${text}`,
                    loggerCtx,
                );
                failures.push(department);
            }
        }
        if (failures.length > 0) {
            throw new Error(`Territory task planning failed for ${failures.length} department(s)`);
        }
        return { departments: departments.size, queued };
    }

    planOne(ctx: RequestContext, departmentErpId: string): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            territoryTaskLockKey(departmentErpId),
            async txCtx => {
                if (!(await this.settings.isEnabled(txCtx, TERRITORY_TASK_NOTIFICATION_TYPE))) {
                    return false;
                }
                const list = await this.feed.listForDepartment(txCtx, departmentErpId);
                const items = toTaskItems(list);
                const hash = contentHash(items);
                const [latest] = await ctxQuery<EpisodeState[]>(
                    this.connection,
                    txCtx,
                    `SELECT episode, status, revision, "ackedHash", "sendStatus"
                       FROM external_territory_task_episode
                      WHERE "departmentErpId" = $1 ORDER BY episode DESC LIMIT 1`,
                    [departmentErpId],
                );
                const decision = planDepartment(latest ?? null, list.length, hash);
                if (decision.kind === 'skip') return false;
                if (decision.kind === 'close-local') {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `UPDATE external_territory_task_episode
                            SET status = 'closed', "closedOutcome" = 'auto-closed', "updatedAt" = now()
                          WHERE "departmentErpId" = $1 AND episode = $2`,
                        [departmentErpId, latest.episode],
                    );
                    return false;
                }
                const episode = decision.kind === 'new-episode' ? decision.episode : latest.episode;
                const businessKey = businessKeyOf(departmentErpId, episode);
                const body = buildTerritoryTaskBody({
                    sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                    managerPublicUrl: this.options.managerPublicUrl,
                    departmentErpId,
                    departmentName:
                        (await this.feed.departmentName(txCtx, departmentErpId)) ?? departmentErpId,
                    episode,
                    revision: decision.revision,
                    items: decision.kind === 'send' && decision.closes ? [] : items,
                });
                const closes = decision.kind === 'send' && decision.closes;
                const pending = [
                    body,
                    closes ? contentHash([]) : hash,
                    closes,
                    idempotencyKeyOf(businessKey, decision.revision),
                    list.length,
                ];
                if (decision.kind === 'new-episode') {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `INSERT INTO external_territory_task_episode
                            (uuid, "departmentErpId", episode, "businessKey", status, revision,
                             "pendingBody", "pendingHash", "pendingCloses", "idempotencyKey", "itemsTotal",
                             "sendStatus", "nextRetryAt")
                         VALUES (gen_random_uuid(), $1, $2, $3, 'open', 1, $4, $5, $6, $7, $8, 'queued', now())`,
                        [departmentErpId, episode, businessKey, ...pending],
                    );
                } else {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `UPDATE external_territory_task_episode SET revision = $8, ${PENDING_COLUMNS}
                          WHERE "departmentErpId" = $1 AND episode = $2`,
                        [departmentErpId, episode, ...pending, decision.revision],
                    );
                }
                return true;
            },
        );
    }
}
