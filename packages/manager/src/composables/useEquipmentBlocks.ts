import { ref, watch, type Ref } from 'vue';
import type { EquipmentBlockView } from '../api/contractEquipment';

// A null key means nothing to show; a failed read shows no block rather than a wrong one.
export function useEquipmentBlocks(
    key: () => string | null,
    load: (key: string) => Promise<EquipmentBlockView[]>,
): Ref<EquipmentBlockView[]> {
    const blocks = ref<EquipmentBlockView[]>([]);
    watch(
        key,
        async value => {
            blocks.value = [];
            if (!value) return;
            try {
                blocks.value = await load(value);
            } catch {
                blocks.value = [];
            }
        },
        { immediate: true },
    );
    return blocks;
}
