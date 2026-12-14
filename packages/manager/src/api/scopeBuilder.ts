import type { ScopeSubject } from '../utils/scopeSlices';
import type { ScopeTree } from '../utils/scopeDraft';
import { adminApi } from './client';
import {
    ScopeBuilderCheckDocument,
    ScopeBuilderPreviewDocument,
    type ScopeBuilderCheckQuery,
    type ScopeBuilderPreviewQuery,
} from './generated/graphql';

export type ScopePreviewResult = ScopeBuilderPreviewQuery['previewScope'];
export type ScopeCheckResult = ScopeBuilderCheckQuery['checkScope'];
export type ScopeEvaluation = ScopePreviewResult['sample'][number];

export async function previewScope(
    subjectType: ScopeSubject,
    tree: ScopeTree,
    skip = 0,
): Promise<ScopePreviewResult> {
    return (await adminApi(ScopeBuilderPreviewDocument, { subjectType, tree, skip })).previewScope;
}

export async function checkScope(
    subjectType: ScopeSubject,
    tree: ScopeTree,
    subjectId: string,
): Promise<ScopeCheckResult> {
    return (await adminApi(ScopeBuilderCheckDocument, { subjectType, tree, subjectId })).checkScope;
}
