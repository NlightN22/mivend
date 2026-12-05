import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { TerritoryTaskKind } from '../entities/external-territory-task-episode.entity';
import { idempotencyKeyOf } from './territory-task-body';
import type { TaskSubject } from './territory-task-body';
import { planSubject } from './territory-task-plan';
import type { EpisodeState } from './territory-task-plan';

// The unassigned list keeps the lock key it always had.
export const territoryTaskLockKey = (
    subjectErpId: string,
    kind: TerritoryTaskKind = 'territory.unassigned',
): string =>
    kind === 'territory.unassigned'
        ? `territory-task:${subjectErpId}`
        : `territory-task:${kind}:${subjectErpId}`;

export interface TaskList {
    count: number;
    hash: string;
    emptyHash: string;
    businessKey: (episode: number) => string;
    // `closes` sends the empty list that closes the open task.
    body: (episode: number, revision: number, closes: boolean) => Promise<object>;
}

const PENDING_COLUMNS = `"pendingBody" = $4, "pendingHash" = $5, "pendingCloses" = $6, "idempotencyKey" = $7,
    "itemsTotal" = $8, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
    "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now()`;

// The caller holds the lock of the recipient inside a transaction; true when a revision was queued.
export async function queueTaskList(
    connection: TransactionalConnection,
    ctx: RequestContext,
    kind: TerritoryTaskKind,
    subject: TaskSubject,
    list: TaskList,
): Promise<boolean> {
    const [latest] = await ctxQuery<EpisodeState[]>(
        connection,
        ctx,
        `SELECT episode, status, revision, "ackedHash", "sendStatus"
           FROM external_territory_task_episode
          WHERE "taskKind" = $1 AND "subjectErpId" = $2 ORDER BY episode DESC LIMIT 1`,
        [kind, subject.id],
    );
    const decision = planSubject(latest ?? null, list.count, list.hash);
    if (decision.kind === 'skip') return false;
    if (decision.kind === 'close-local') {
        await ctxQuery(
            connection,
            ctx,
            `UPDATE external_territory_task_episode
                SET status = 'closed', "closedOutcome" = 'auto-closed', "updatedAt" = now()
              WHERE "taskKind" = $1 AND "subjectErpId" = $2 AND episode = $3`,
            [kind, subject.id, latest.episode],
        );
        return false;
    }
    const episode = decision.kind === 'new-episode' ? decision.episode : latest.episode;
    const businessKey = list.businessKey(episode);
    const closes = decision.kind === 'send' && decision.closes;
    const pending = [
        await list.body(episode, decision.revision, closes),
        closes ? list.emptyHash : list.hash,
        closes,
        idempotencyKeyOf(businessKey, decision.revision),
        list.count,
    ];
    if (decision.kind === 'new-episode') {
        await ctxQuery(
            connection,
            ctx,
            `INSERT INTO external_territory_task_episode
                (uuid, "taskKind", "subjectErpId", episode, "businessKey", status, revision,
                 "pendingBody", "pendingHash", "pendingCloses", "idempotencyKey", "itemsTotal",
                 "sendStatus", "nextRetryAt", "subjectKind")
             VALUES (gen_random_uuid(), $1, $2, $3, $9, 'open', 1, $4, $5, $6, $7, $8, 'queued', now(), $10)`,
            [kind, subject.id, episode, ...pending, businessKey, subject.kind],
        );
    } else {
        await ctxQuery(
            connection,
            ctx,
            `UPDATE external_territory_task_episode SET revision = $9, ${PENDING_COLUMNS}
              WHERE "taskKind" = $1 AND "subjectErpId" = $2 AND episode = $3`,
            [kind, subject.id, episode, ...pending, decision.revision],
        );
    }
    return true;
}
