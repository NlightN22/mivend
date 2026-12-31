import { ref, watch, type Ref } from 'vue';
import type { EquipmentBlockView } from '../api/contractEquipment';

export interface EquipmentBlocksState {
    blocks: Ref<EquipmentBlockView[]>;
    failed: Ref<boolean>;
}

// A null key means nothing to show; a failed read is flagged, never shown as an empty list.
export function useEquipmentBlocks(
    key: () => string | null,
    load: (key: string) => Promise<EquipmentBlockView[]>,
): EquipmentBlocksState {
    const blocks = ref<EquipmentBlockView[]>([]);
    const failed = ref(false);
    watch(
        key,
        async value => {
            blocks.value = [];
            failed.value = false;
            if (!value) return;
            try {
                blocks.value = await load(value);
            } catch {
                failed.value = true;
            }
        },
        { immediate: true },
    );
    return { blocks, failed };
}
