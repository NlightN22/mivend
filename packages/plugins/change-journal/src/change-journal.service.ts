import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertFilterValues, ctxQuery } from 'shared';

import type { FieldChanges } from './change-journal.types';

export interface ChangeJournalEntryView {
    id: string;
    occurredAt: Date;
    actorType: string;
    userId: string | null;
    administratorId: string | null;
    source: string;
    requestId: string | null;
    sessionId: string | null;
    entityType: string;
    entityId: string;
    entityUuid: string | null;
    action: string;
    changes: FieldChanges;
}

export interface ChangeJournalPage {
    items: ChangeJournalEntryView[];
    totalItems: number;
}

export interface ChangeJournalFilter {
    // Lists follow the picker rule: the empty string is "Not specified" (NULL or empty).
    entityTypes?: string[] | null;
    excludeEntityTypes?: string[] | null;
    actorTypes?: string[] | null;
    excludeActorTypes?: string[] | null;
    userIds?: string[] | null;
    excludeUserIds?: string[] | null;
    administratorIds?: string[] | null;
    excludeAdministratorIds?: string[] | null;
    actions?: string[] | null;
    excludeActions?: string[] | null;
    occurredAfter?: Date | null;
    occurredBefore?: Date | null;
    search?: string | null;
}

export interface PageArgs {
    skip?: number | null;
    take?: number | null;
}

export const MAX_TAKE = 100;

const COLUMNS = `id::text AS id, "occurredAt", "actorType", "userId", "administratorId", "source",
    "requestId", "sessionId", "entityType", "entityId", "entityUuid", "action", "changes"`;

export function memberClauses(
    column: string,
    include: string[] | null | undefined,
    exclude: string[] | null | undefined,
    base: number,
): { where: string[]; params: unknown[] } {
    assertFilterValues(include, exclude);
    const where: string[] = [];
    const params: unknown[] = [];
    const bind = (values: string[]): string => {
        params.push(values);
        return `$${base + params.length}::text[]`;
    };
    const empty = `(${column} IS NULL OR ${column}::text = '')`;
    const present = `(${column} IS NOT NULL AND ${column}::text <> '')`;
    if (include?.length) {
        const real = include.filter(v => v !== '');
        const any = real.length ? `${column}::text = ANY(${bind(real)})` : '';
        if (real.length === include.length) where.push(any);
        else where.push(any ? `(${any} OR ${empty})` : empty);
    }
    if (exclude?.length) {
        const real = exclude.filter(v => v !== '');
        const none = real.length ? `NOT (${column}::text = ANY(${bind(real)}))` : '';
        if (real.length === exclude.length) where.push(`(${column} IS NULL OR ${none})`);
        else where.push(none ? `(${none} AND ${present})` : present);
    }
    return { where, params };
}

function filterClauses(
    filter: ChangeJournalFilter,
    offset: number,
): { where: string[]; params: unknown[] } {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown): void => {
        if (value === undefined || value === null || value === '') return;
        params.push(value);
        where.push(sql.replace('?', `$${offset + params.length}`));
    };
    const addList = (
        column: string,
        include?: string[] | null,
        exclude?: string[] | null,
    ): void => {
        const member = memberClauses(`"${column}"`, include, exclude, offset + params.length);
        where.push(...member.where);
        params.push(...member.params);
    };
    addList('entityType', filter.entityTypes, filter.excludeEntityTypes);
    addList('actorType', filter.actorTypes, filter.excludeActorTypes);
    addList('userId', filter.userIds, filter.excludeUserIds);
    addList('administratorId', filter.administratorIds, filter.excludeAdministratorIds);
    addList('action', filter.actions, filter.excludeActions);
    add('"occurredAt" >= ?', filter.occurredAfter);
    add('"occurredAt" < ?', filter.occurredBefore);
    const term = filter.search?.trim();
    add('"changes"::text ILIKE ?', term ? `%${term.replace(/[\\%_]/g, '\\$&')}%` : null);
    return { where, params };
}

@Injectable()
export class ChangeJournalService {
    constructor(private connection: TransactionalConnection) {}

    // The entity is fixed by the caller; a filter only narrows it and its entityType is ignored.
    findForEntity(
        ctx: RequestContext,
        entityType: string,
        entityId: string,
        page: PageArgs,
        filter: ChangeJournalFilter = {},
    ): Promise<ChangeJournalPage> {
        const extra = filterClauses({ ...filter, entityTypes: null, excludeEntityTypes: null }, 2);
        return this.page(
            ctx,
            ['"entityType" = $1', '"entityId" = $2', ...extra.where],
            [entityType, entityId, ...extra.params],
            page,
        );
    }

    // Several entity types at once, each with its own ids; the caller has already checked the scope of every id.
    findForEntities(
        ctx: RequestContext,
        groups: ReadonlyArray<{ entityType: string; entityIds: string[] }>,
        page: PageArgs,
        filter: ChangeJournalFilter = {},
    ): Promise<ChangeJournalPage> {
        const live = groups.filter(group => group.entityIds.length > 0);
        if (live.length === 0) return Promise.resolve({ items: [], totalItems: 0 });
        const params: unknown[] = [];
        const any = live.map(group => {
            params.push(group.entityType, group.entityIds);
            return `("entityType" = $${params.length - 1} AND "entityId" = ANY($${params.length}::text[]))`;
        });
        const extra = filterClauses(filter, params.length);
        return this.page(
            ctx,
            [`(${any.join(' OR ')})`, ...extra.where],
            [...params, ...extra.params],
            page,
        );
    }

    findFiltered(
        ctx: RequestContext,
        filter: ChangeJournalFilter,
        page: PageArgs,
    ): Promise<ChangeJournalPage> {
        const { where, params } = filterClauses(filter, 0);
        return this.page(ctx, where, params, page);
    }

    // Distinct user ids by prefix for the page's filter picker; the caller applies the scope check.
    async suggestUserIds(ctx: RequestContext, prefix: string, limit = 10): Promise<string[]> {
        const text = prefix
            .trim()
            .slice(0, 64)
            .replace(/[\\%_]/g, '\\$&');
        const rows = await ctxQuery<Array<{ value: string }>>(
            this.connection,
            ctx,
            `SELECT DISTINCT "userId" AS value FROM "change_journal_entry"
              WHERE "userId" IS NOT NULL AND "userId" LIKE $1 || '%'
              ORDER BY 1 LIMIT $2`,
            [text, Math.min(Math.max(limit, 1), 20)],
        );
        return rows.map(r => r.value);
    }

    // One bounded statement per batch; SKIP LOCKED lets concurrent sweeps split the work.
    async deleteOlderThan(ctx: RequestContext, cutoff: Date, batchSize: number): Promise<number> {
        const rows = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `WITH doomed AS (
                SELECT id FROM "change_journal_entry" WHERE "occurredAt" < $1
                ORDER BY "occurredAt" LIMIT $2 FOR UPDATE SKIP LOCKED
             ), d AS (DELETE FROM "change_journal_entry" e USING doomed WHERE e.id = doomed.id RETURNING 1)
             SELECT count(*)::int AS n FROM d`,
            [cutoff, batchSize],
        );
        return rows[0]?.n ?? 0;
    }

    private async page(
        ctx: RequestContext,
        where: string[],
        params: unknown[],
        page: PageArgs,
    ): Promise<ChangeJournalPage> {
        const take = Math.min(Math.max(page.take ?? 20, 0), MAX_TAKE);
        const skip = Math.max(page.skip ?? 0, 0);
        const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const n = params.length;
        const items =
            take === 0
                ? []
                : await ctxQuery<ChangeJournalEntryView[]>(
                      this.connection,
                      ctx,
                      `SELECT ${COLUMNS} FROM "change_journal_entry" ${clause}
                       ORDER BY "occurredAt" DESC, id DESC LIMIT $${n + 1} OFFSET $${n + 2}`,
                      [...params, take, skip],
                  );
        const count = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS n FROM "change_journal_entry" ${clause}`,
            params,
        );
        return { items, totalItems: count[0]?.n ?? 0 };
    }
}
