import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';
import { TerritoryUnassignedFeedService } from '@mivend/plugin-territories';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildTerritoryTaskBody,
    businessKeyOf,
    contentHash,
    TERRITORY_TASK_KIND,
    toTaskItems,
} from './territory-task-body';
import type { TaskSubject } from './territory-task-body';
import { TERRITORY_TASK_NOTIFICATION_TYPE } from './territory-task-type.registrar';
import { queueTaskList, territoryTaskLockKey } from './episode-queue';

// Decides under the recipient lock and only queues the request; the sender calls Work with no lock held.
@Injectable()
export class TerritoryTaskPlannerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly feed: TerritoryUnassignedFeedService,
        private readonly settings: NotificationTypeSettingService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ recipients: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        if (!(await this.settings.isEnabled(ctx, TERRITORY_TASK_NOTIFICATION_TYPE))) {
            return { recipients: 0, queued: 0 };
        }
        const open = await ctxQueryBounded<{ kind: TaskSubject['kind']; id: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "subjectKind" AS kind, "subjectErpId" AS id FROM external_territory_task_episode
              WHERE "taskKind" = $1 AND status = 'open'`,
            [TERRITORY_TASK_KIND],
            50_000,
        );
        const subjects = new Map<string, TaskSubject>();
        for (const subject of [...(await this.feed.recipientsWithUnassigned(ctx)), ...open]) {
            subjects.set(`${subject.kind}:${subject.id}`, subject);
        }
        let queued = 0;
        const failures: string[] = [];
        for (const subject of subjects.values()) {
            try {
                if (await this.planOne(ctx, subject)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(
                    `Territory task planning failed for ${subject.id}: ${text}`,
                    loggerCtx,
                );
                failures.push(subject.id);
            }
        }
        if (failures.length > 0) {
            throw new Error(`Territory task planning failed for ${failures.length} recipient(s)`);
        }
        return { recipients: subjects.size, queued };
    }

    planOne(ctx: RequestContext, subject: TaskSubject): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            territoryTaskLockKey(subject.id),
            async txCtx => {
                if (!(await this.settings.isEnabled(txCtx, TERRITORY_TASK_NOTIFICATION_TYPE))) {
                    return false;
                }
                const list = await this.feed.listForRecipient(txCtx, subject);
                const items = toTaskItems(list, this.options.managerPublicUrl);
                const hash = contentHash(items);
                return queueTaskList(this.connection, txCtx, TERRITORY_TASK_KIND, subject, {
                    count: list.length,
                    hash,
                    emptyHash: contentHash([]),
                    businessKey: episode => businessKeyOf(subject.id, episode),
                    body: async (episode, revision, closes) =>
                        buildTerritoryTaskBody({
                            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                            managerPublicUrl: this.options.managerPublicUrl,
                            subject,
                            departmentName:
                                subject.kind === 'department'
                                    ? await this.feed.departmentName(txCtx, subject.id)
                                    : null,
                            episode,
                            revision,
                            items: closes ? [] : items,
                        }),
                });
            },
        );
    }
}
