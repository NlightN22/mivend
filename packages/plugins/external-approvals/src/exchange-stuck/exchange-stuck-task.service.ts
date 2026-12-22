import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { queueTaskList, territoryTaskLockKey } from '../territory-task/episode-queue';
import { httpsLink } from '../request-links';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildStuckBody,
    buildStuckCloseBody,
    EMPTY_HASH,
    episodeKeyOf,
    EXCHANGE_HEALTH_PATH,
    EXCHANGE_STUCK_KIND,
    factHash,
    parseSubjectId,
    subjectIdOf,
} from './exchange-stuck-body';
import type { ExchangeStuckFact } from './exchange-stuck-body';

const MAX_OPEN = 5_000;
export const UPDATE_THROTTLE_MS = 30 * 60_000;

interface LatestEpisode {
    episode: number;
    status: 'open' | 'closed';
    businessKey: string;
    createdAt: Date;
    lastSentAt: Date | null;
    ackedHash: string | null;
}

// One task per episode of a stuck row type; a type without stuck rows closes its open task.
@Injectable()
export class ExchangeStuckTaskService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    // Facts hold every type with stuck rows now; a type with an open task and no fact is over.
    async reconcile(
        facts: readonly ExchangeStuckFact[],
    ): Promise<{ subjects: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const open = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "subjectErpId" AS id FROM external_territory_task_episode
              WHERE "taskKind" = $1 AND status = 'open'`,
            [EXCHANGE_STUCK_KIND],
            MAX_OPEN,
        );
        const byId = new Map(facts.map(f => [subjectIdOf(f.subjectType, f.name), f]));
        const ids = new Set([...byId.keys(), ...open.map(row => row.id)]);
        let queued = 0;
        let failed = 0;
        for (const id of ids) {
            try {
                if (await this.planOne(ctx, id, byId.get(id) ?? null, new Date())) queued += 1;
            } catch (error) {
                failed += 1;
                Logger.error(`Exchange stuck task failed for ${id}: ${String(error)}`, loggerCtx);
            }
        }
        if (failed > 0) throw new Error(`Exchange stuck task pass failed for ${failed} type(s)`);
        return { subjects: ids.size, queued };
    }

    planOne(
        ctx: RequestContext,
        id: string,
        fact: ExchangeStuckFact | null,
        now: Date,
    ): Promise<boolean> {
        return withAggregateLock(
            this.connection,
            ctx,
            territoryTaskLockKey(id, EXCHANGE_STUCK_KIND),
            async txCtx => {
                const [latest] = await ctxQuery<LatestEpisode[]>(
                    this.connection,
                    txCtx,
                    `SELECT episode, status, "businessKey", "createdAt", "lastSentAt", "ackedHash"
                       FROM external_territory_task_episode
                      WHERE "taskKind" = $1 AND "subjectErpId" = $2 ORDER BY episode DESC LIMIT 1`,
                    [EXCHANGE_STUCK_KIND, id],
                );
                const hash = fact ? factHash(fact) : EMPTY_HASH;
                const todayKey = episodeKeyOf(id, now.toISOString().slice(0, 10));
                if (fact && this.holdBack(latest, hash, todayKey, now)) return false;
                const reuse = latest?.status === 'open';
                const { subjectType, name } = parseSubjectId(id);
                return queueTaskList(
                    this.connection,
                    txCtx,
                    EXCHANGE_STUCK_KIND,
                    { kind: 'department', id },
                    {
                        count: fact ? Math.max(1, fact.stuckCount) : 0,
                        hash,
                        emptyHash: EMPTY_HASH,
                        businessKey: episode =>
                            reuse && latest && episode === latest.episode
                                ? latest.businessKey
                                : todayKey,
                        body: async (episode, revision, closes) => {
                            const businessKey =
                                reuse && latest && episode === latest.episode
                                    ? latest.businessKey
                                    : todayKey;
                            const sourceId = this.options.sourceId ?? DEFAULT_SOURCE_ID;
                            return closes || !fact
                                ? buildStuckCloseBody({ sourceId, businessKey, revision })
                                : buildStuckBody({
                                      sourceId,
                                      businessKey,
                                      revision,
                                      fact: { ...fact, subjectType, name },
                                      episodeStartedAt: reuse && latest ? latest.createdAt : now,
                                      documentUrl: httpsLink(
                                          this.options.managerPublicUrl,
                                          EXCHANGE_HEALTH_PATH,
                                      ),
                                  });
                        },
                    },
                );
            },
        );
    }

    // Work refuses a second task under a key it already completed, so a same-day relapse waits for tomorrow.
    private holdBack(
        latest: LatestEpisode | undefined,
        hash: string,
        todayKey: string,
        now: Date,
    ): boolean {
        if (!latest || latest.status === 'closed') return latest?.businessKey === todayKey;
        return (
            latest.ackedHash !== hash &&
            latest.lastSentAt !== null &&
            now.getTime() - latest.lastSentAt.getTime() < UPDATE_THROTTLE_MS
        );
    }
}
