import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import {
    fetchTransferPreview,
    fetchTransferTargets,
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
    reason: Ref<string>;
    preview: Ref<TerritoryTransferPreview | null>;
    canSubmit: ComputedRef<boolean>;
    saving: Ref<boolean>;
    failed: Ref<boolean>;
    submit: () => Promise<boolean>;
}

// The picker lists the active territories of the channel from every department; the server checks the rest.
export function useTerritoryTransferDialog(
    from: { id: string; channelId: string },
    counterpartyIds: string[],
): TerritoryTransferDialogState {
    const targets = ref<TransferTarget[]>([]);
    const targetId = ref('');
    const reason = ref('');
    const preview = ref<TerritoryTransferPreview | null>(null);
    const saving = ref(false);
    const failed = ref(false);

    void fetchTransferTargets(from.channelId, { take: TARGET_LIMIT })
        .then(items => {
            targets.value = items
                .filter(t => t.id !== from.id)
                .map(t => ({
                    value: t.id,
                    label: t.departmentName ? `${t.name} (${t.departmentName})` : t.name,
                }));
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

    const canSubmit = computed(
        () => counterpartyIds.length > 0 && targetId.value !== '' && reason.value.trim() !== '',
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
        reason,
        preview,
        canSubmit,
        saving,
        failed,
        submit,
    };
}
