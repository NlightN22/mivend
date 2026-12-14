import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    DocumentScopePort,
    type DocumentScopeEvaluator,
    type ScopedDocument,
} from '@mivend/plugin-price-entry';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { toTree, type GroupInput } from './scope-input';
import { ScopeSaveService } from './scope-save.service';
import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';

const SCOPES_OF_REQUESTS = `
SELECT s.uuid::text AS scope, r.uuid::text AS request
  FROM discount_grant_request r
  JOIN applicability_scope s ON s."ownerType" = 'special-terms' AND s."ownerUuid"::text = r.uuid::text
 WHERE r.uuid::text = ANY($1) AND s.purpose = 'main'
UNION ALL
SELECT s.uuid::text, r.uuid::text
  FROM discount_grant_request r
  JOIN marketing_activity m ON m."grantRequestId" = r.id::text
  JOIN applicability_scope s ON s."ownerType" = 'marketing-activity' AND s."ownerUuid"::text = m.uuid::text
 WHERE r.uuid::text = ANY($1) AND s.purpose = 'main'`;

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
            SCOPES_OF_REQUESTS,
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

    async attach(ctx: RequestContext, document: ScopedDocument, tree: unknown): Promise<void> {
        await this.saver.attach(ctx, document, toTree(tree as GroupInput));
    }
}
