import type { DraftGroup, ScopeDraft, ScopeTree, ScopeValue } from '../utils/scopeDraft';
import { fromTree, storedIds, withLabels } from '../utils/scopeTreeRead';
import type { ScopeSubject } from '../utils/scopeSlices';
import { adminApi } from './client';
import {
    ScopeBuilderSavedDocument,
    ScopeBuilderSaveDocument,
    ScopeValueLabelsDocument,
} from './generated/graphql';

export interface ScopeOwner {
    ownerType: string;
    ownerUuid: string;
    purpose?: string;
}

export interface SavedScope {
    subjectType: string;
    mode: string;
    version: number;
    tree: ScopeTree;
}

export async function fetchSavedScope(owner: ScopeOwner): Promise<SavedScope | null> {
    const { applicabilityScope } = await adminApi(ScopeBuilderSavedDocument, { ...owner });
    if (!applicabilityScope) return null;
    const { tree, ...rest } = applicabilityScope;
    return {
        ...rest,
        tree: {
            ...tree,
            operator: tree.operator as DraftGroup['operator'],
            groups: tree.groups.map(g => ({
                ...g,
                operator: g.operator as DraftGroup['operator'],
                groups: [],
            })),
        },
    };
}

export async function saveScope(
    owner: ScopeOwner,
    subjectType: ScopeSubject,
    tree: ScopeTree,
    expectedVersion: number | null,
): Promise<{ version: number; mode: string }> {
    const input = { ...owner, subjectType, tree, expectedVersion };
    return (await adminApi(ScopeBuilderSaveDocument, { input })).saveApplicabilityScope;
}

const LABEL_PAGE = 200;

// The draft of a stored tree, with the names of its stored values.
export async function draftOfTree(tree: ScopeTree): Promise<ScopeDraft> {
    const draft = fromTree(tree);
    const labels = new Map<string, ScopeValue[]>();
    for (const [sliceKey, ids] of storedIds(draft)) {
        const found: ScopeValue[] = [];
        for (let at = 0; at < ids.length; at += LABEL_PAGE) {
            const page = ids.slice(at, at + LABEL_PAGE);
            const answer = await adminApi(ScopeValueLabelsDocument, { sliceKey, ids: page });
            found.push(...answer.scopeValueLabels);
        }
        labels.set(sliceKey, found);
    }
    return withLabels(draft, labels);
}
