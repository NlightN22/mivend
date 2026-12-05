import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';
import { RangeGainFeedService } from '@mivend/plugin-territories';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { queueTaskList, territoryTaskLockKey } from './episode-queue';
import {
    buildRangeGainBody,
    RANGE_GAIN_TASK_KIND,
    rangeGainHash,
    rangeGainKeyOf,
    toRangeGainItems,
} from './range-gain-body';

// One open list per head: every territory of the head with a product gain, queued only when it changed.
@Injectable()
export class RangeGainTaskPlannerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly feed: RangeGainFeedService,
        private readonly settings: NotificationTypeSettingService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ recipients: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        if (!(await this.settings.isEnabled(ctx, RANGE_GAIN_TASK_KIND))) {
            return { recipients: 0, queued: 0 };
        }
        const open = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "subjectErpId" AS id FROM external_territory_task_episode
              WHERE "taskKind" = $1 AND status = 'open'`,
            [RANGE_GAIN_TASK_KIND],
            50_000,
        );
        const recipients = new Set([
            ...(await this.feed.recipients(ctx)),
            ...open.map(row => row.id),
        ]);
        let queued = 0;
        let failed = 0;
        for (const erpId of recipients) {
            try {
                if (await this.planOne(ctx, erpId)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Range gain task planning failed for ${erpId}: ${text}`, loggerCtx);
                failed += 1;
            }
        }
        if (failed > 0) throw new Error(`Range gain planning failed for ${failed} recipient(s)`);
        return { recipients: recipients.size, queued };
    }

    planOne(ctx: RequestContext, erpId: string): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            territoryTaskLockKey(erpId, RANGE_GAIN_TASK_KIND),
            async txCtx => {
                if (!(await this.settings.isEnabled(txCtx, RANGE_GAIN_TASK_KIND))) return false;
                const items = toRangeGainItems(await this.feed.listForRecipient(txCtx, erpId));
                return queueTaskList(
                    this.connection,
                    txCtx,
                    RANGE_GAIN_TASK_KIND,
                    { kind: 'assignee', id: erpId },
                    {
                        count: items.length,
                        hash: rangeGainHash(items),
                        emptyHash: rangeGainHash([]),
                        businessKey: episode => rangeGainKeyOf(erpId, episode),
                        body: async (episode, revision, closes) =>
                            buildRangeGainBody({
                                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                                managerPublicUrl: this.options.managerPublicUrl,
                                assigneeErpId: erpId,
                                episode,
                                revision,
                                items: closes ? [] : items,
                            }),
                    },
                );
            },
        );
    }
}
