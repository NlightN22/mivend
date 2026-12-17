import type { RequestContext } from '@vendure/core';

export const SCOPED_DOCUMENT_TYPES = ['special-terms', 'marketing-activity'] as const;
export type ScopedDocumentType = (typeof SCOPED_DOCUMENT_TYPES)[number];

export interface ScopedDocument {
    ownerType: ScopedDocumentType;
    ownerUuid: string;
}

export interface DocumentScopeEvaluator {
    // Of these grant requests, those whose document has a saved scope that does not take the counterparty.
    outside(
        ctx: RequestContext,
        requestUuids: string[],
        counterpartyId: string | null,
    ): Promise<Set<string>>;
    // Saves the scope of a document being created, in the caller's transaction.
    attach(ctx: RequestContext, document: ScopedDocument, tree: unknown): Promise<void>;
    // Whether the document already has a saved scope.
    exists(ctx: RequestContext, document: ScopedDocument): Promise<boolean>;
    // Gives a renewal a copy of the scope of the terms it replaces, in the caller's transaction.
    inherit(ctx: RequestContext, fromRuleErpId: string, toRequestUuid: string): Promise<void>;
}

// The applicability scope plugin registers itself here; without it no document can have a scope.
export class DocumentScopePort implements DocumentScopeEvaluator {
    private evaluator: DocumentScopeEvaluator | null = null;

    register(evaluator: DocumentScopeEvaluator): void {
        this.evaluator = evaluator;
    }

    get active(): boolean {
        return this.evaluator !== null;
    }

    async outside(
        ctx: RequestContext,
        requestUuids: string[],
        counterpartyId: string | null,
    ): Promise<Set<string>> {
        if (!this.evaluator || requestUuids.length === 0) return new Set();
        return this.evaluator.outside(ctx, requestUuids, counterpartyId);
    }

    async attach(ctx: RequestContext, document: ScopedDocument, tree: unknown): Promise<void> {
        if (!this.evaluator) throw new Error('No applicability scope plugin is loaded');
        await this.evaluator.attach(ctx, document, tree);
    }

    async exists(ctx: RequestContext, document: ScopedDocument): Promise<boolean> {
        return this.evaluator ? this.evaluator.exists(ctx, document) : false;
    }

    async inherit(
        ctx: RequestContext,
        fromRuleErpId: string,
        toRequestUuid: string,
    ): Promise<void> {
        // Without the plugin no document has a scope, so there is nothing to copy.
        await this.evaluator?.inherit(ctx, fromRuleErpId, toRequestUuid);
    }
}
