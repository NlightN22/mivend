import { computed, ref, shallowRef, watch, type ComputedRef, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { AdminApiError } from '../api/client';
import {
    checkScope,
    previewScope,
    type ScopeCheckResult,
    type ScopePreviewResult,
} from '../api/scopeBuilder';
import {
    draftIssue,
    toTree,
    type DraftIssue,
    type ScopeDraft,
    type ScopeValue,
} from '../utils/scopeDraft';
import type { ScopeSubject } from '../utils/scopeSlices';

export interface ScopeFailure {
    code: string | null;
}

export const scopeFailure = (e: unknown): ScopeFailure => {
    console.warn('[scope-builder] request failed:', e);
    const code = e instanceof AdminApiError ? String(e.extensions?.code ?? '') : '';
    return { code: code || null };
};

export interface ScopeEvaluationState {
    preview: ShallowRef<ScopePreviewResult | null>;
    previewing: Ref<boolean>;
    runPreview: () => Promise<void>;
    loadMore: () => Promise<void>;
    check: ShallowRef<ScopeCheckResult | null>;
    checking: Ref<boolean>;
    runCheck: (target: ScopeValue) => Promise<void>;
    clearCheck: () => void;
    issue: ComputedRef<DraftIssue | null>;
    failure: Ref<ScopeFailure | null>;
}

// Preview and check of the draft as it is now; nothing is written.
export function useScopeEvaluation(
    subject: () => ScopeSubject,
    draft: Ref<ScopeDraft>,
): ScopeEvaluationState {
    const preview = shallowRef<ScopePreviewResult | null>(null);
    const check = shallowRef<ScopeCheckResult | null>(null);
    const failure = ref<ScopeFailure | null>(null);
    const issue = computed(() => draftIssue(draft.value));

    const previewRun = useLatestRequest(
        async (more: ScopePreviewResult | null) => {
            const tree = toTree(draft.value);
            if (!tree) return null;
            try {
                const next = await previewScope(subject(), tree, more?.sample.length ?? 0);
                return {
                    result: more ? { ...next, sample: [...more.sample, ...next.sample] } : next,
                };
            } catch (e) {
                return { error: scopeFailure(e) };
            }
        },
        outcome => {
            if (!outcome) return;
            failure.value = outcome.error ?? null;
            if (outcome.result) preview.value = outcome.result;
        },
    );

    const checkRun = useLatestRequest(
        async (target: ScopeValue) => {
            const tree = toTree(draft.value);
            if (!tree) return null;
            try {
                return { result: await checkScope(subject(), tree, target.id) };
            } catch (e) {
                return { error: scopeFailure(e) };
            }
        },
        outcome => {
            if (!outcome) return;
            failure.value = outcome.error ?? null;
            check.value = outcome.result ?? null;
        },
    );

    function clearCheck(): void {
        checkRun.cancel();
        check.value = null;
    }

    // An edited condition makes the shown result describe something else.
    watch(
        () => `${subject()} ${JSON.stringify(draft.value)}`,
        () => {
            previewRun.cancel();
            clearCheck();
            preview.value = null;
            failure.value = null;
        },
    );

    return {
        preview,
        previewing: previewRun.loading,
        runPreview: () => previewRun.run(null),
        loadMore: () => previewRun.run(preview.value),
        check,
        checking: checkRun.loading,
        runCheck: (target: ScopeValue) => checkRun.run(target),
        clearCheck,
        issue,
        failure,
    };
}
