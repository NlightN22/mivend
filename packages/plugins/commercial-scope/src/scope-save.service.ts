import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, Permission, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { callerMayUse } from './scope-access';
import { compileScope } from './scope-compile';
import { ScopeError } from './scope-errors';
import { ScopeOwnerLock } from './scope-owner-lock';
import { scopeCondition } from './scope-sql';
import { loadScopeByOwner, scopeLockKey, type StoredScope } from './scope-store';
import { appendHistory, replaceTree } from './scope-tree-write';
import { flattenCriteria, validateTree } from './scope-validate';
import { SliceCatalogService } from './slice-catalog.service';
import type { GroupNode, SubjectType } from './types';

export interface SaveScopeInput {
    ownerType: string;
    ownerUuid: string;
    purpose?: string | null;
    subjectType: SubjectType;
    tree: GroupNode;
    // The version the editor started from; absent only when the scope is new.
    expectedVersion?: number | null;
}

// jsonb reorders object keys, so compare with sorted keys.
const stable = (value: unknown): string =>
    JSON.stringify(value, (_key, v: unknown) =>
        v && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
            : v,
    );

const sameTree = (a: GroupNode, b: GroupNode): boolean => stable(a) === stable(b);

// Normalises what the client sent so equal trees compare equal.
export function canonicalTree(node: GroupNode): GroupNode {
    return {
        operator: node.operator,
        criteria: node.criteria.map(c => ({
            sliceKey: c.sliceKey,
            operator: c.operator,
            value: c.value ?? null,
            exclude: c.exclude === true,
        })),
        groups: node.groups.map(canonicalTree),
    };
}

@Injectable()
export class ScopeSaveService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly catalog: SliceCatalogService,
        private readonly owners: ScopeOwnerLock,
    ) {}

    async save(ctx: RequestContext, input: SaveScopeInput): Promise<StoredScope> {
        const tree = canonicalTree(input.tree);
        const owner = {
            ownerType: input.ownerType,
            ownerUuid: input.ownerUuid,
            purpose: input.purpose?.trim() || 'main',
        };
        if (!this.owners.accepts(owner.ownerType, input.subjectType)) {
            throw new ScopeError('ownerMismatch');
        }
        const criteria = validateTree(tree, input.subjectType, callerMayUse(ctx));
        scopeCondition(input.subjectType, compileScope(tree));
        const versions = await this.catalog.versions(ctx, [
            ...new Set(criteria.map(c => c.sliceKey)),
        ]);
        return this.owners.hold(ctx, owner, (ownerCtx, editable) =>
            withAggregateLock(this.connection, ownerCtx, scopeLockKey(owner), async txCtx => {
                const existing = await loadScopeByOwner(this.connection, txCtx, owner);
                if (!existing) {
                    if (!editable) throw new ScopeError('ownerLocked');
                    return this.create(txCtx, owner, input, tree, versions);
                }
                if (existing.subjectType !== input.subjectType) {
                    throw new ScopeError('ownerMismatch');
                }
                const unchanged = sameTree(existing.tree, tree);
                const sameBase = input.expectedVersion === existing.version;
                if (unchanged && (sameBase || input.expectedVersion == null)) return existing;
                if (!editable) throw new ScopeError('ownerLocked');
                if (!sameBase) throw new ScopeError('versionConflict');
                if (existing.mode === 'frozen') throw new ScopeError('frozen');
                return this.update(txCtx, existing, tree, versions);
            }),
        );
    }

    // For a document being created in the caller's transaction: nobody else can see it yet.
    async attach(
        ctx: RequestContext,
        owner: { ownerType: string; ownerUuid: string },
        tree: GroupNode,
    ): Promise<void> {
        if (!ctx.userHasPermissions(['ManageCommercialScope' as Permission])) {
            throw new ForbiddenError();
        }
        const input: SaveScopeInput = { ...owner, subjectType: 'counterparty', tree };
        const canonical = canonicalTree(tree);
        const criteria = validateTree(canonical, 'counterparty', callerMayUse(ctx));
        scopeCondition('counterparty', compileScope(canonical));
        const versions = await this.catalog.versions(ctx, [
            ...new Set(criteria.map(c => c.sliceKey)),
        ]);
        const key = { ...owner, purpose: 'main' };
        await withAggregateLock(this.connection, ctx, scopeLockKey(key), txCtx =>
            this.create(txCtx, key, input, canonical, versions),
        );
    }

    // The same scope under a new document, frozen list included; no slice right is asked to keep it.
    async copy(
        ctx: RequestContext,
        source: StoredScope,
        owner: { ownerType: string; ownerUuid: string; purpose?: string },
    ): Promise<void> {
        const key = { ...owner, purpose: owner.purpose ?? 'main' };
        const versions = await this.catalog.versions(ctx, [
            ...new Set(flattenCriteria(source.tree).map(c => c.sliceKey)),
        ]);
        await withAggregateLock(this.connection, ctx, scopeLockKey(key), async txCtx => {
            const input = { ...owner, subjectType: source.subjectType, tree: source.tree };
            const made = await this.create(txCtx, key, input, source.tree, versions);
            if (source.mode !== 'frozen') return;
            await ctxQuery(
                this.connection,
                txCtx,
                `INSERT INTO scope_frozen_member ("scopeId", "subjectId")
                 SELECT $1, "subjectId" FROM scope_frozen_member WHERE "scopeId" = $2`,
                [made.id, source.id],
            );
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE applicability_scope SET mode = 'frozen', "frozenAt" = $2, "frozenFromVersion" = version
                  WHERE id = $1`,
                [made.id, source.frozenAt],
            );
        });
    }

    private async create(
        ctx: RequestContext,
        owner: { ownerType: string; ownerUuid: string; purpose: string },
        input: SaveScopeInput,
        tree: GroupNode,
        versions: ReadonlyMap<string, number>,
    ): Promise<StoredScope> {
        if (input.expectedVersion != null) throw new ScopeError('versionConflict');
        const [{ id }] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose, "subjectType", "createdByUserId")
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [
                randomUUID(),
                owner.ownerType,
                owner.ownerUuid,
                owner.purpose,
                input.subjectType,
                ctx.activeUserId ?? null,
            ],
        );
        await replaceTree(this.connection, ctx, id, tree, versions);
        await appendHistory(this.connection, ctx, id, 1, 'saved', { tree, mode: 'dynamic' });
        return this.reload(ctx, owner);
    }

    private async update(
        ctx: RequestContext,
        existing: StoredScope,
        tree: GroupNode,
        versions: ReadonlyMap<string, number>,
    ): Promise<StoredScope> {
        const version = existing.version + 1;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE applicability_scope SET version = $2, "updatedAt" = now() WHERE id = $1`,
            [existing.id, version],
        );
        await replaceTree(this.connection, ctx, existing.id, tree, versions);
        await appendHistory(this.connection, ctx, existing.id, version, 'saved', {
            tree,
            mode: 'dynamic',
        });
        return this.reload(ctx, existing);
    }

    private async reload(
        ctx: RequestContext,
        owner: { ownerType: string; ownerUuid: string; purpose: string },
    ): Promise<StoredScope> {
        const scope = await loadScopeByOwner(this.connection, ctx, owner);
        if (!scope) throw new ScopeError('notFound');
        return scope;
    }
}
