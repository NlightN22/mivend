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
import type { TaskSubject } from './territory-task-body';
import { TERRITORY_TASK_NOTIFICATION_TYPE } from './territory-task-type.registrar';
import { planSubject } from './territory-task-plan';
import type { EpisodeState } from './territory-task-plan';

export const territoryTaskLockKey = (subjectErpId: string): string =>
    `territory-task:${subjectErpId}`;

const PENDING_COLUMNS = `"pendingBody" = $3, "pendingHash" = $4, "pendingCloses" = $5, "idempotencyKey" = $6,
    "itemsTotal" = $7, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
    "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now()`;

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
            `SELECT DISTINCT "subjectKind" AS kind, "subjectErpId" AS id FROM external_territory_task_episode WHERE status = 'open'`,
            [],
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
                const items = toTaskItems(list);
                const hash = contentHash(items);
                const [latest] = await ctxQuery<EpisodeState[]>(
                    this.connection,
                    txCtx,
                    `SELECT episode, status, revision, "ackedHash", "sendStatus"
                       FROM external_territory_task_episode
                      WHERE "subjectErpId" = $1 ORDER BY episode DESC LIMIT 1`,
                    [subject.id],
                );
                const decision = planSubject(latest ?? null, list.length, hash);
                if (decision.kind === 'skip') return false;
                if (decision.kind === 'close-local') {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `UPDATE external_territory_task_episode
                            SET status = 'closed', "closedOutcome" = 'auto-closed', "updatedAt" = now()
                          WHERE "subjectErpId" = $1 AND episode = $2`,
                        [subject.id, latest.episode],
                    );
                    return false;
                }
                const episode = decision.kind === 'new-episode' ? decision.episode : latest.episode;
                const businessKey = businessKeyOf(subject.id, episode);
                const body = buildTerritoryTaskBody({
                    sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                    managerPublicUrl: this.options.managerPublicUrl,
                    subject,
                    departmentName:
                        subject.kind === 'department'
                            ? await this.feed.departmentName(txCtx, subject.id)
                            : null,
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
                            (uuid, "subjectErpId", "subjectKind", episode, "businessKey", status, revision,
                             "pendingBody", "pendingHash", "pendingCloses", "idempotencyKey", "itemsTotal",
                             "sendStatus", "nextRetryAt")
                         VALUES (gen_random_uuid(), $1, $9, $2, $3, 'open', 1, $4, $5, $6, $7, $8, 'queued', now())`,
                        [subject.id, episode, businessKey, ...pending, subject.kind],
                    );
                } else {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `UPDATE external_territory_task_episode SET revision = $8, ${PENDING_COLUMNS}
                          WHERE "subjectErpId" = $1 AND episode = $2`,
                        [subject.id, episode, ...pending, decision.revision],
                    );
                }
                return true;
            },
        );
    }
}
