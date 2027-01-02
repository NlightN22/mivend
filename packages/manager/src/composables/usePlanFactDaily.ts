import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchPlanFactDaily, type PlanFactDaily } from '../api/planFactDaily';

// The chart never waits longer than this: a late answer is the unavailable notice, not an endless skeleton.
export const PLAN_FACT_DAILY_WAIT_MS = 15_000;

function withDeadline<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error('plan fact daily timeout')),
            PLAN_FACT_DAILY_WAIT_MS,
        );
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function usePlanFactDaily(administratorId: () => string): {
    card: Ref<PlanFactDaily | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    lineId: Ref<string | null>;
} {
    const card = ref<PlanFactDaily | null>(null);
    const failed = ref(false);
    const lineId = ref<string | null>(null);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await withDeadline(fetchPlanFactDaily(administratorId(), lineId.value));
            } catch (error) {
                console.warn('[dashboard] could not load the plan against fact by day:', error);
                return null;
            }
        },
        result => {
            card.value = result;
            failed.value = result === null;
        },
    );
    watch([administratorId, lineId], () => void run(), { immediate: true });
    return { card, loading, failed, lineId };
}
