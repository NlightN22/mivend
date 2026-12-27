import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { InboundStream } from './types';

// One quarter of every batch is reserved for due parked rows so they do not wait for the pending backlog.
export const PARKED_SHARE_DENOMINATOR = 4;

// A quarter of the batch goes to the oldest rows past this eligibility age, whatever their level, so no stream waits forever.
export const AGED_SHARE_DENOMINATOR = 4;
export const AGED_AFTER_MS = 10 * 60 * 1000;

const UNLISTED_LEVEL = 2147483647;

// The pool is wider than the batch, so a claimer that skips rows locked by a competitor still fills its batch.
const POOL_FACTOR = 8;

export function parkedReserve(limit: number): number {
    return limit > 1 ? Math.ceil(limit / PARKED_SHARE_DENOMINATOR) : 0;
}

// Pending/stale take the batch minus the parked rows that fit the reserve; spare slots flow either way.
export function agedReserve(limit: number): number {
    return limit > 1 ? Math.ceil(limit / AGED_SHARE_DENOMINATOR) : 0;
}

export function mergeAged(aged: string[], leveled: string[], limit: number): string[] {
    const reserve = agedReserve(limit);
    const head = aged.slice(0, reserve);
    const taken = new Set(head);
    return [...head, ...leveled.filter(id => !taken.has(id))].slice(0, limit);
}

export function mergeCandidates(pending: string[], parked: string[], limit: number): string[] {
    const pendingTake = Math.min(
        pending.length,
        limit - Math.min(parked.length, parkedReserve(limit)),
    );
    return [...pending.slice(0, pendingTake), ...parked.slice(0, limit - pendingTake)];
}

const LEVEL_EXPR = `COALESCE((SELECT l.level FROM unnest($2::text[], $3::int[]) AS l(stream, level)
                        WHERE l.stream = integration_inbox_event.stream), ${UNLISTED_LEVEL})`;

type IdRows = Array<{ id: string }>;

const STALE_OR_PENDING = `(e.status = 'pending'
    OR (e.status = 'processing' AND e.updated_at < now() - ($4 || ' milliseconds')::interval))`;

// Locks the rows it returns and skips those a competing claimer holds, so concurrent claimers take disjoint rows.
// The WHERE is rechecked on the locked row version, so a row a competitor just claimed and committed is dropped.
function lockedTop(branches: string, order: string, stillClaimable: string, take: string): string {
    return `SELECT e.id FROM integration_inbox_event e
        JOIN (SELECT combined.id, combined.lvl, combined.eligible_at FROM (${branches}) combined
              ${order} LIMIT ${take} * ${POOL_FACTOR}) combined ON combined.id = e.id
        WHERE e.eligible_at <= now() AND ${stillClaimable}
        ${order} LIMIT ${take} FOR UPDATE OF e SKIP LOCKED`;
}

// Params: $1 limit, $2 level names, $3 level values, $4 stale ms, $5.. per-stream values.
// One equality lookup per stream, not an IN-list (docs/environments.md), so every branch stays index-friendly.
function statusBranches(
    status: string,
    streamValues: string[],
    unlisted: boolean,
    extra = '',
): string {
    const branches = streamValues.map(
        (_, i) => `(SELECT id, eligible_at, ${LEVEL_EXPR} AS lvl FROM integration_inbox_event
            WHERE status = '${status}' AND stream = $${5 + i} AND eligible_at <= now() ${extra}
            ORDER BY eligible_at ASC, id ASC LIMIT $1 * ${POOL_FACTOR})`,
    );
    if (unlisted) {
        branches.push(`(SELECT id, eligible_at, ${UNLISTED_LEVEL} AS lvl FROM integration_inbox_event
            WHERE status = '${status}' AND stream <> ALL($2::text[]) AND $3::int[] IS NOT NULL AND eligible_at <= now() ${extra}
            ORDER BY eligible_at ASC, id ASC LIMIT $1 * ${POOL_FACTOR})`);
    }
    return branches.join(' UNION ALL ');
}

// Streams absent from the level table sort after every listed level; an empty table keeps FIFO.
export async function findClaimCandidateIds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    limit: number,
    staleMs: number,
    levels: ReadonlyMap<string, number>,
    streams?: InboundStream[],
): Promise<string[]> {
    const filtered = streams !== undefined && streams.length > 0;
    const names = [...levels.keys()];
    const streamValues: string[] = filtered ? streams : names;
    // The unfiltered mode scans (indexes lead with stream); production callers always pass streams.
    const unlisted = !filtered;
    const base: unknown[] = [limit, names, [...levels.values()], staleMs, ...streamValues];
    const order = 'ORDER BY combined.lvl ASC, combined.eligible_at ASC, combined.id ASC';

    // eligible_at <= now() is the #96 backoff guard — see markFailed/the entity's own comment.
    const streamFilter = filtered ? `AND stream = ANY($${base.length + 1}::text[])` : '';
    const staleParams = filtered ? [...base, streams] : base;
    const staleBranch = `(SELECT id, eligible_at, ${LEVEL_EXPR} AS lvl FROM integration_inbox_event
        WHERE status = 'processing' AND eligible_at <= now()
          AND updated_at < now() - ($4 || ' milliseconds')::interval ${streamFilter}
        ORDER BY eligible_at ASC, id ASC LIMIT $1 * ${POOL_FACTOR})`;
    const pendingSql = `${statusBranches('pending', streamValues, unlisted)} UNION ALL ${staleBranch}`;
    const pending = await ctxQuery<IdRows>(
        connection,
        ctx,
        lockedTop(pendingSql, order, STALE_OR_PENDING, '$1'),
        staleParams,
    );

    const agedSql = statusBranches(
        'pending',
        streamValues,
        unlisted,
        `AND eligible_at < now() - interval '${AGED_AFTER_MS} milliseconds' AND $4::bigint >= 0`,
    );
    const aged =
        agedReserve(limit) === 0
            ? []
            : await ctxQuery<IdRows>(
                  connection,
                  ctx,
                  lockedTop(
                      agedSql,
                      'ORDER BY combined.eligible_at ASC, combined.id ASC',
                      "e.status = 'pending'",
                      String(agedReserve(limit)),
                  ),
                  base,
              );
    const leveled = mergeAged(
        aged.map(r => r.id),
        pending.map(r => r.id),
        limit,
    );
    // Parked rows lock only what the merge can still take: the reserve, or the slots the other rows leave free.
    const parkedTake = Math.max(parkedReserve(limit), limit - leveled.length, 1);
    // Postgres rejects an unreferenced bound parameter, so the parked branches reference $4 harmlessly.
    const parkedSql = statusBranches(
        'dependency_missing',
        streamValues,
        unlisted,
        'AND $4::bigint >= 0',
    );
    const parked = await ctxQuery<IdRows>(
        connection,
        ctx,
        lockedTop(parkedSql, order, "e.status = 'dependency_missing'", String(parkedTake)),
        base,
    );
    return mergeCandidates(
        leveled,
        parked.map(r => r.id),
        limit,
    );
}

// Cheap idle check, a superset of what a claim can take: no row here means claimBatch returns nothing.
export async function hasClaimableRows(
    connection: TransactionalConnection,
    ctx: RequestContext,
    staleMs: number,
    streams?: InboundStream[],
): Promise<boolean> {
    const filtered = streams !== undefined && streams.length > 0;
    const rows = await ctxQuery<Array<{ found: boolean }>>(
        connection,
        ctx,
        `SELECT EXISTS (SELECT 1 FROM integration_inbox_event
            WHERE eligible_at <= now()
              AND (status IN ('pending', 'dependency_missing')
                   OR (status = 'processing' AND updated_at < now() - ($1 || ' milliseconds')::interval))
              ${filtered ? 'AND stream = ANY($2::text[])' : ''}) AS found`,
        filtered ? [staleMs, streams] : [staleMs],
    );
    return rows[0]?.found === true;
}
