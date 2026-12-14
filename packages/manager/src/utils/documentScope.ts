import { emptyDraft, toTree, type DraftIssue, type ScopeDraft, type ScopeTree } from './scopeDraft';

export interface DocumentScopeState {
    enabled: boolean;
    // The document already has a saved scope: switching the limit off then saves "everyone".
    hasSaved: boolean;
    draft: ScopeDraft;
    issue: DraftIssue | null;
}

export const blankDocumentScope = (): DocumentScopeState => ({
    enabled: false,
    hasSaved: false,
    draft: emptyDraft(),
    issue: null,
});

export const everyoneDraft = (): ScopeDraft => ({ ...emptyDraft(), coverage: 'all' });

// Nothing to send for a document that was never limited.
export const scopeActive = (scope: DocumentScopeState): boolean => scope.enabled || scope.hasSaved;

// An unfinished limit must stop the document: saving it without one would apply it to more customers.
export const scopeReady = (scope: DocumentScopeState): boolean =>
    !scope.enabled || scope.issue === null;

export const newDocumentTree = (scope: DocumentScopeState): ScopeTree | null =>
    scope.enabled ? toTree(scope.draft) : null;
