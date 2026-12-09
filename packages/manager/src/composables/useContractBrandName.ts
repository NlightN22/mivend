import { ref, watch, type Ref } from 'vue';
import { brandsByIds } from '../api/territoryProduct';

// The brand lookup needs a right not every viewer has: without it the id is shown.
export function useContractBrandName(brandId: () => string | null): Ref<string> {
    const name = ref('');
    watch(
        brandId,
        async id => {
            name.value = '';
            if (!id) return;
            try {
                name.value = (await brandsByIds([id]))[0]?.label ?? id;
            } catch {
                name.value = id;
            }
        },
        { immediate: true },
    );
    return name;
}
