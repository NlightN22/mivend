import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchCountSplit, type CountSplit, type CountSplitBy } from '../api/salesPlanCountSplit';

export interface CountSplitTarget {
    planId: string;
    lineId: string;
    kpiCode: string;
    month: string | null;
}

export interface CountSplitState {
    by: Ref<CountSplitBy | null>;
    result: Ref<CountSplit | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
}

// The fact only, for the chosen line and month; counts of different values overlap, so nothing is summed here.
export function useCountSplit(target: () => CountSplitTarget): CountSplitState {
    const by = ref<CountSplitBy | null>(null);
    const result = ref<CountSplit | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            const { month, ...rest } = target();
            if (!by.value || !month) return undefined;
            try {
                return await fetchCountSplit({ ...rest, month, by: by.value });
            } catch (e) {
                console.warn('[sales-plans] could not load the split:', e);
                return null;
            }
        },
        answer => {
            failed.value = answer === null;
            result.value = answer ?? null;
        },
    );
    watch([by, () => target().month, () => target().lineId], () => {
        result.value = null;
        failed.value = false;
        void run();
    });
    return { by, result, loading, failed };
}
