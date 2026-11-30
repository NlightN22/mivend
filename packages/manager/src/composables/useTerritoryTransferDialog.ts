import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { fetchTerritories } from '../api/territoriesList';
import { isIsoDay } from '../api/territories';
import {
    fetchTransferPreview,
    requestTerritoryTransfer,
    type TerritoryTransferPreview,
} from '../api/territoryTransfers';

const TARGET_LIMIT = 100;

export interface TransferTarget {
    value: string;
    label: string;
}

export interface TerritoryTransferDialogState {
    targets: Ref<TransferTarget[]>;
    targetId: Ref<string>;
    effectiveDate: Ref<string>;
    reason: Ref<string>;
    preview: Ref<TerritoryTransferPreview | null>;
    dateInvalid: ComputedRef<boolean>;
    canSubmit: ComputedRef<boolean>;
    saving: Ref<boolean>;
    failed: Ref<boolean>;
    submit: () => Promise<boolean>;
}

// The server checks scope, channel and membership again; this only offers the active territories of the channel.
export function useTerritoryTransferDialog(
    from: { id: string; channelId: string },
    counterpartyIds: string[],
): TerritoryTransferDialogState {
    const targets = ref<TransferTarget[]>([]);
    const targetId = ref('');
    const effectiveDate = ref('');
    const reason = ref('');
    const preview = ref<TerritoryTransferPreview | null>(null);
    const saving = ref(false);
    const failed = ref(false);

    void fetchTerritories({
        take: TARGET_LIMIT,
        filter: { channelId: { eq: from.channelId }, status: { eq: 'active' } },
    })
        .then(page => {
            targets.value = page.items
                .filter(t => t.id !== from.id)
                .map(t => ({ value: t.id, label: t.name }));
        })
        .catch((e: unknown) => console.warn('[territories] could not load the targets:', e));

    watch(targetId, async id => {
        preview.value = null;
        if (!id) return;
        try {
            const next = await fetchTransferPreview(from.id, id);
            if (targetId.value === id) preview.value = next;
        } catch (e) {
            console.warn('[territories] could not preview the transfer:', e);
        }
    });

    const dateInvalid = computed(() => !isIsoDay(effectiveDate.value));
    const canSubmit = computed(
        () =>
            counterpartyIds.length > 0 &&
            targetId.value !== '' &&
            !dateInvalid.value &&
            reason.value.trim() !== '',
    );

    async function submit(): Promise<boolean> {
        failed.value = false;
        if (!canSubmit.value) return false;
        saving.value = true;
        try {
            await requestTerritoryTransfer({
                fromTerritoryId: from.id,
                toTerritoryId: targetId.value,
                counterpartyIds,
                reason: reason.value.trim(),
                effectiveDate: effectiveDate.value,
            });
            return true;
        } catch (e) {
            console.warn('[territories] could not request the transfer:', e);
            failed.value = true;
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        targets,
        targetId,
        effectiveDate,
        reason,
        preview,
        dateInvalid,
        canSubmit,
        saving,
        failed,
        submit,
    };
}
