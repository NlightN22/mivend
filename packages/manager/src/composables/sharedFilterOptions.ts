import { ref, type Ref } from 'vue';
import type { FilterOption } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

// One lazy, shared load of a small reference list for filter pickers; names are display only, so a failure leaves it empty.
export function sharedFilterOptions(
    name: string,
    load: () => Promise<FilterOption[]>,
): () => Ref<FilterOption[]> {
    const options = ref<FilterOption[]>([]);
    let loading: Promise<void> | null = null;
    return () => {
        loading ??= load()
            .then(list => {
                options.value = list;
            })
            .catch(e => {
                loading = null;
                console.warn(`[filters] could not load ${name}:`, e);
            });
        return options;
    };
}
