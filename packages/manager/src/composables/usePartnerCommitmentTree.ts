import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import {
    activatePartnerCommitment,
    cancelPartnerCommitment,
    fetchPartnerCommitmentTree,
    savePartnerDistribution,
    type PartnerCommitmentTree,
} from '../api/partnerCommitmentTree';
import { i18n } from '../i18n';
import {
    distributionParts,
    draftComplete,
    draftOf,
    type DraftPart,
} from '../utils/partnerCommitmentDraft';

// Server refusals are shown by their stable code in the viewer's language.
export function partnerCommitmentFailure(error: unknown): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    const key = `partnerCommitmentTree.errors.${code}`;
    if (code && i18n.global.te(key)) return i18n.global.t(key);
    return error instanceof AdminApiError
        ? error.message
        : i18n.global.t('partnerCommitmentTree.errors.unknown');
}

export interface PartnerCommitmentTreeState {
    tree: Ref<PartnerCommitmentTree | null>;
    parts: Ref<DraftPart[]>;
    reason: Ref<string>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    dirty: ComputedRef<boolean>;
    complete: ComputedRef<boolean>;
    reload: () => Promise<void>;
    save: () => Promise<void>;
    activate: () => Promise<void>;
    cancel: () => Promise<void>;
}

export function usePartnerCommitmentTree(id: () => string): PartnerCommitmentTreeState {
    const tree = ref<PartnerCommitmentTree | null>(null);
    const parts = ref<DraftPart[]>([]);
    const reason = ref('');
    const loading = ref(true);
    const failed = ref(false);
    const saving = ref(false);
    const failure = ref('');
    const stored = ref('');
    let latest = 0;

    async function reload(): Promise<void> {
        const run = ++latest;
        loading.value = true;
        failed.value = false;
        try {
            const found = await fetchPartnerCommitmentTree(id());
            if (run !== latest) return;
            tree.value = found;
            parts.value = found ? draftOf(found) : [];
            stored.value = JSON.stringify(distributionParts(parts.value));
        } catch (e) {
            console.warn('[partner commitment] could not load:', e);
            if (run === latest) failed.value = true;
        } finally {
            if (run === latest) loading.value = false;
        }
    }

    async function write(work: (id: string, version: number) => Promise<void>): Promise<void> {
        const header = tree.value?.commitment;
        if (!header) return;
        saving.value = true;
        failure.value = '';
        try {
            await work(header.id, header.version);
            reason.value = '';
            await reload();
        } catch (e) {
            failure.value = partnerCommitmentFailure(e);
        } finally {
            saving.value = false;
        }
    }

    const why = (): string | null => reason.value.trim() || null;
    onMounted(reload);
    watch(id, reload);

    return {
        tree,
        parts,
        reason,
        loading,
        failed,
        saving,
        failure,
        dirty: computed(() => JSON.stringify(distributionParts(parts.value)) !== stored.value),
        complete: computed(() => draftComplete(parts.value)),
        reload,
        save: () =>
            write((commitmentId, expectedVersion) =>
                savePartnerDistribution({
                    id: commitmentId,
                    expectedVersion,
                    parts: distributionParts(parts.value),
                    reason: why(),
                }),
            ),
        activate: () => write((c, v) => activatePartnerCommitment(c, v, why())),
        cancel: () => write((c, v) => cancelPartnerCommitment(c, v, why())),
    };
}
