import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { draftOfTree, fetchSavedScope, saveScope, type ScopeOwner } from '../api/scopeSaved';
import { emptyDraft, toTree, type ScopeDraft, type ScopeTree } from '../utils/scopeDraft';
import type { ScopeSubject } from '../utils/scopeSlices';
import { scopeFailure, type ScopeFailure } from './useScopeEvaluation';

export interface ScopeModelSource {
    subjectType: () => ScopeSubject;
    modelValue: () => ScopeTree | null | undefined;
    draft: () => ScopeDraft | undefined;
    owner: () => ScopeOwner | null;
    emitTree: (tree: ScopeTree | null) => void;
    emitDraft: (draft: ScopeDraft) => void;
}

export interface ScopeModelState {
    draft: Ref<ScopeDraft>;
    loading: Ref<boolean>;
    loadFailure: Ref<ScopeFailure | null>;
    frozen: Ref<boolean>;
    save: (owner?: ScopeOwner | null, expected?: number | null) => Promise<boolean>;
}

// The editor state behind the two v-models and, when the document exists, its stored scope.
export function useScopeModel(source: ScopeModelSource): ScopeModelState {
    const own = shallowRef<ScopeDraft>(emptyDraft());
    const loadFailure = ref<ScopeFailure | null>(null);
    const loading = ref(false);
    const frozen = ref(false);
    let version: number | null = null;
    let lastTree = 'null';

    const draft: Ref<ScopeDraft> = computed({
        get: () => source.draft() ?? own.value,
        set: next => {
            own.value = next;
            source.emitDraft(next);
            const tree = toTree(next);
            lastTree = JSON.stringify(tree);
            source.emitTree(tree);
        },
    });

    async function load(read: () => Promise<ScopeDraft | null>): Promise<void> {
        loading.value = true;
        loadFailure.value = null;
        try {
            const next = await read();
            if (next) draft.value = next;
        } catch (e) {
            loadFailure.value = scopeFailure(e);
        } finally {
            loading.value = false;
        }
    }

    // A tree from the host that this editor did not produce replaces the draft.
    watch(
        () => JSON.stringify(source.modelValue() ?? null),
        text => {
            if (text === 'null' || text === lastTree) return;
            lastTree = text;
            void load(() => draftOfTree(source.modelValue() as ScopeTree));
        },
        { immediate: true },
    );

    watch(
        () => JSON.stringify(source.owner()),
        () => {
            const owner = source.owner();
            version = null;
            frozen.value = false;
            if (!owner) return;
            void load(async () => {
                const saved = await fetchSavedScope(owner);
                if (!saved || saved.subjectType !== source.subjectType()) return null;
                version = saved.version;
                frozen.value = saved.mode === 'frozen';
                // What the host already holds wins over the stored tree.
                return source.modelValue() ? null : draftOfTree(saved.tree);
            });
        },
        { immediate: true },
    );

    // For the host to call after its document is saved; `owner` covers a document created just now.
    // `expected` is for a scope this editor never loaded, such as a renewal's server-made copy.
    async function save(
        owner: ScopeOwner | null = source.owner(),
        expected: number | null = version,
    ): Promise<boolean> {
        const tree = toTree(draft.value);
        if (!owner || !tree) return false;
        const saved = await saveScope(owner, source.subjectType(), tree, expected);
        version = saved.version;
        frozen.value = saved.mode === 'frozen';
        return true;
    }

    return { draft, loading, loadFailure, frozen, save };
}
