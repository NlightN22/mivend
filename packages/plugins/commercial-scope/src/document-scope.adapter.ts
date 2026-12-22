import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    DocumentScopePort,
    type DocumentScopeEvaluator,
    type ScopedDocument,
} from '@mivend/plugin-price-entry';
import { ctxQuery, ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { toTree, type GroupInput } from './scope-input';
import { loadScopeByUuid } from './scope-store';
import { ScopeSaveService } from './scope-save.service';
import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';

// `requests` is a fixed SQL condition on the request uuid, never input.
const scopesOfRequests = (requests: string): string => `
SELECT s.uuid::text AS scope, r.uuid::text AS request, r.id AS "requestId"
  FROM discount_grant_request r
  JOIN applicability_scope s ON s."ownerType" = 'special-terms' AND s."ownerUuid"::text = r.uuid::text
 WHERE ${requests} AND s.purpose = 'main'
UNION ALL
SELECT s.uuid::text, r.uuid::text, r.id
  FROM discount_grant_request r
  JOIN discount_registry_entry e ON e."grantRequestId"::text = r.id::text
  JOIN marketing_activity_mechanic l ON l."registryEntryId" = e.id
  JOIN marketing_activity m ON m.id = l."activityId"
  JOIN applicability_scope s ON s."ownerType" = 'marketing-activity' AND s."ownerUuid"::text = m.uuid::text
 WHERE ${requests} AND s.purpose = 'main'`;

// Tells pricing which documents leave a counterparty out; only a definite match keeps one in.
@Injectable()
export class DocumentScopeAdapter implements DocumentScopeEvaluator, OnApplicationBootstrap {
    constructor(
        private readonly scopes: ScopeSavedEvaluationService,
        private readonly saver: ScopeSaveService,
        private readonly port: DocumentScopePort,
        private readonly connection: TransactionalConnection,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async outside(
        ctx: RequestContext,
        requestUuids: string[],
        counterpartyId: string | null,
    ): Promise<Set<string>> {
        const scoped = await ctxQueryBounded<{ scope: string; request: string }>(
            this.connection,
            ctx,
            scopesOfRequests('r.uuid::text = ANY($1)'),
            [requestUuids],
            KEYSET_CEILING,
        );
        const outside = new Set<string>();
        for (const { scope, request } of scoped) {
            const answer = counterpartyId
                ? await this.scopes.evaluate(ctx, scope, [Number(counterpartyId)])
                : null;
            if (answer?.subjects[0]?.result !== 'matched') outside.add(request);
        }
        return outside;
    }

    async exists(ctx: RequestContext, document: ScopedDocument): Promise<boolean> {
        const rows = await ctxQuery<Array<{ one: number }>>(
            this.connection,
            ctx,
            `SELECT 1 AS one FROM applicability_scope
              WHERE "ownerType" = $1 AND "ownerUuid"::text = $2 AND purpose = 'main' LIMIT 1`,
            [document.ownerType, document.ownerUuid],
        );
        return rows.length > 0;
    }

    async inherit(
        ctx: RequestContext,
        fromRuleErpId: string,
        toRequestUuid: string,
    ): Promise<void> {
        const [found] = await ctxQuery<Array<{ scope: string }>>(
            this.connection,
            ctx,
            `SELECT x.scope FROM (${scopesOfRequests('r."ruleErpId" = $1')}) x ORDER BY x."requestId" DESC LIMIT 1`,
            [fromRuleErpId],
        );
        if (!found) return;
        const source = await loadScopeByUuid(this.connection, ctx, found.scope);
        if (!source) return;
        await this.saver.copy(ctx, source, {
            ownerType: 'special-terms',
            ownerUuid: toRequestUuid,
        });
    }

    async attach(ctx: RequestContext, document: ScopedDocument, tree: unknown): Promise<void> {
        await this.saver.attach(ctx, document, toTree(tree as GroupInput));
    }
}
