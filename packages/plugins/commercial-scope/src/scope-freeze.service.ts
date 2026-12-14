import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { compileScope } from './scope-compile';
import { withStatementTimeout } from './scope-db';
import { ScopeError } from './scope-errors';
import { ScopeOwnerLock } from './scope-owner-lock';
import { scopeCondition, SUBJECT_BASE } from './scope-sql';
import { loadScopeByUuid, scopeLockKey, type StoredScope } from './scope-store';
import { appendHistory } from './scope-tree-write';
import { flattenCriteria } from './scope-validate';
import { SliceFreshnessService } from './slice-freshness.service';
import { MAX_FROZEN_MEMBERS } from './types';

// Freeze and unfreeze take the same lock as an edit, so a membership never mixes two versions of a tree.
@Injectable()
export class ScopeFreezeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly freshness: SliceFreshnessService,
        private readonly owners: ScopeOwnerLock,
    ) {}

    async freeze(ctx: RequestContext, scopeUuid: string): Promise<StoredScope> {
        return this.locked(ctx, scopeUuid, async (txCtx, scope, editable) => {
            if (scope.mode === 'frozen') return scope;
            if (!editable) throw new ScopeError('ownerLocked');
            const fresh = await this.freshness.of(txCtx, flattenCriteria(scope.tree));
            const base = SUBJECT_BASE[scope.subjectType];
            const compiled = compileScope(scope.tree, fresh.stale);
            const counting = scopeCondition(scope.subjectType, compiled);
            const inserting = scopeCondition(scope.subjectType, compiled, [scope.id]);
            const members = await withStatementTimeout(this.connection, txCtx, async inner => {
                const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                    this.connection,
                    inner,
                    `SELECT count(*)::int AS n FROM (SELECT 1 FROM ${base.from}
                       WHERE ${counting.sql} LIMIT ${MAX_FROZEN_MEMBERS + 1}) t`,
                    counting.values,
                );
                if (n > MAX_FROZEN_MEMBERS) throw new ScopeError('tooLargeToFreeze');
                const [{ written }] = await ctxQuery<Array<{ written: number }>>(
                    this.connection,
                    inner,
                    `WITH ins AS (INSERT INTO scope_frozen_member ("scopeId", "subjectId")
                       SELECT $1, ${base.id} FROM ${base.from} WHERE ${inserting.sql} RETURNING 1)
                     SELECT count(*)::int AS written FROM ins`,
                    inserting.values,
                );
                if (written > MAX_FROZEN_MEMBERS) throw new ScopeError('tooLargeToFreeze');
                return written;
            });
            const version = scope.version + 1;
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE applicability_scope SET mode = 'frozen', "frozenAt" = now(), "frozenFromVersion" = $2,
                        version = $3, "updatedAt" = now() WHERE id = $1`,
                [scope.id, scope.version, version],
            );
            await appendHistory(this.connection, txCtx, scope.id, version, 'frozen', {
                tree: scope.tree,
                mode: 'frozen',
                members,
                dataDate: fresh.dataDate.toISOString(),
            });
            return this.reload(txCtx, scopeUuid);
        });
    }

    async unfreeze(ctx: RequestContext, scopeUuid: string): Promise<StoredScope> {
        return this.locked(ctx, scopeUuid, async (txCtx, scope, editable) => {
            if (scope.mode === 'dynamic') return scope;
            if (!editable) throw new ScopeError('ownerLocked');
            await ctxQuery(
                this.connection,
                txCtx,
                `DELETE FROM scope_frozen_member WHERE "scopeId" = $1`,
                [scope.id],
            );
            const version = scope.version + 1;
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE applicability_scope SET mode = 'dynamic', "frozenAt" = NULL, "frozenFromVersion" = NULL,
                        version = $2, "updatedAt" = now() WHERE id = $1`,
                [scope.id, version],
            );
            await appendHistory(this.connection, txCtx, scope.id, version, 'unfrozen', {
                tree: scope.tree,
                mode: 'dynamic',
            });
            return this.reload(txCtx, scopeUuid);
        });
    }

    private async locked(
        ctx: RequestContext,
        scopeUuid: string,
        work: (
            txCtx: RequestContext,
            scope: StoredScope,
            editable: boolean,
        ) => Promise<StoredScope>,
    ): Promise<StoredScope> {
        const head = await loadScopeByUuid(this.connection, ctx, scopeUuid);
        if (!head) throw new ScopeError('notFound');
        return this.owners.hold(ctx, head, (ownerCtx, editable) =>
            withAggregateLock(this.connection, ownerCtx, scopeLockKey(head), async txCtx => {
                const scope = await loadScopeByUuid(this.connection, txCtx, scopeUuid);
                if (!scope) throw new ScopeError('notFound');
                return work(txCtx, scope, editable);
            }),
        );
    }

    private async reload(ctx: RequestContext, scopeUuid: string): Promise<StoredScope> {
        const scope = await loadScopeByUuid(this.connection, ctx, scopeUuid);
        if (!scope) throw new ScopeError('notFound');
        return scope;
    }
}
