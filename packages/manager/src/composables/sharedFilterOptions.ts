import { ref, type Ref } from 'vue';
import type { FilterOption } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

export interface SharedFilterOptions {
    (): Ref<FilterOption[]>;
    // Forgets the list; the next use reads it again.
    reset: () => void;
}

const resets = new Set<() => void>();

// The lists are read inside the caller's scope: another session must never see them.
export function resetSharedFilterOptions(): void {
    for (const reset of resets) reset();
}

// One lazy, shared load of a small reference list for filter pickers; names are display only, so a failure leaves it empty.
export function sharedFilterOptions(
    name: string,
    load: () => Promise<FilterOption[]>,
    forget: () => void = () => undefined,
): SharedFilterOptions {
    const options = ref<FilterOption[]>([]);
    let loading: Promise<void> | null = null;
    let generation = 0;
    const use = (): Ref<FilterOption[]> => {
        const mine = generation;
        loading ??= load()
            .then(list => {
                if (mine === generation) options.value = list;
            })
            .catch(e => {
                if (mine === generation) loading = null;
                console.warn(`[filters] could not load ${name}:`, e);
            });
        return options;
    };
    const reset = (): void => {
        generation += 1;
        loading = null;
        options.value = [];
        forget();
    };
    resets.add(reset);
    return Object.assign(use, { reset });
}
