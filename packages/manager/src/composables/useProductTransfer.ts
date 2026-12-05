import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchProductTransferPreview,
    productTransferInput,
    requestProductTransfer,
    type ProductTransferPreview,
} from '../api/territoryProductTransfers';
import { emptyDraft, serverMessage, type RuleDraft } from '../api/territoryProductRules';
import { replaceDraft } from '../api/territoryRuleModel';
import { fetchTransferTargets } from '../api/territoryTransfers';
import { useRangeLabels, type RangeLabels } from './useRangeLabels';

const TARGET_LIMIT = 100;
const PREVIEW_DELAY_MS = 600;

export interface ProductTransferState {
    targets: Ref<Array<{ value: string; label: string }>>;
    targetId: Ref<string>;
    reason: Ref<string>;
    drafts: Ref<RuleDraft[]>;
    labels: RangeLabels;
    preview: Ref<ProductTransferPreview | null>;
    pending: Ref<boolean>;
    previewFailed: Ref<string>;
    canSubmit: ComputedRef<boolean>;
    saving: Ref<boolean>;
    submitError: Ref<string>;
    addRule: () => void;
    update: (draft: RuleDraft) => void;
    remove: (key: string) => void;
    submit: () => Promise<boolean>;
}

export function useProductTransfer(from: { id: string; channelId: string }): ProductTransferState {
    const targets = ref<Array<{ value: string; label: string }>>([]);
    const targetId = ref('');
    const reason = ref('');
    const drafts = ref<RuleDraft[]>([emptyDraft(false)]);
    const preview = ref<ProductTransferPreview | null>(null);
    const pending = ref(false);
    const previewFailed = ref('');
    const saving = ref(false);
    const submitError = ref('');
    let timer: ReturnType<typeof setTimeout> | undefined;

    void fetchTransferTargets(from.channelId, { take: TARGET_LIMIT, type: 'product' })
        .then(items => {
            targets.value = items
                .filter(t => t.id !== from.id)
                .map(t => ({
                    value: t.id,
                    label: t.departmentName ? `${t.name} (${t.departmentName})` : t.name,
                }));
        })
        .catch((e: unknown) => console.warn('[territories] could not load the targets:', e));

    const input = computed(() => productTransferInput(from.id, targetId.value, drafts.value));
    const { run, cancel } = useLatestRequest(
        async () => {
            const current = input.value;
            if (!current) return null;
            try {
                return { ok: true as const, value: await fetchProductTransferPreview(current) };
            } catch (e) {
                return { ok: false as const, message: serverMessage(e) || 'error' };
            }
        },
        result => {
            pending.value = false;
            preview.value = result?.ok ? result.value : null;
            previewFailed.value = result && !result.ok ? result.message : '';
        },
    );

    watch(
        () => JSON.stringify(input.value),
        () => {
            clearTimeout(timer);
            cancel();
            preview.value = null;
            previewFailed.value = '';
            pending.value = input.value !== null;
            if (input.value) timer = setTimeout(() => void run(), PREVIEW_DELAY_MS);
        },
    );
    onBeforeUnmount(() => clearTimeout(timer));

    const canSubmit = computed(
        () =>
            preview.value !== null &&
            preview.value.blockers.length === 0 &&
            reason.value.trim() !== '',
    );

    async function submit(): Promise<boolean> {
        const current = input.value;
        if (!current || !canSubmit.value) return false;
        saving.value = true;
        submitError.value = '';
        try {
            await requestProductTransfer(current, reason.value.trim());
            return true;
        } catch (e) {
            console.warn('[territories] could not request the product transfer:', e);
            submitError.value = serverMessage(e) || 'error';
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        targets,
        targetId,
        reason,
        drafts,
        labels: useRangeLabels(),
        preview,
        pending,
        previewFailed,
        canSubmit,
        saving,
        submitError,
        addRule: () => (drafts.value = [...drafts.value, emptyDraft(false)]),
        update: draft => (drafts.value = replaceDraft(drafts.value, draft)),
        remove: key => (drafts.value = drafts.value.filter(d => d.key !== key)),
        submit,
    };
}
