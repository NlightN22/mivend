import { ref, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchTopPartners, type TopPartners } from '../api/topPartners';

// The chart never waits longer than this: a late answer is the unavailable notice, not an endless skeleton.
export const TOP_PARTNERS_WAIT_MS = 15_000;

function withDeadline<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('top partners timeout')), TOP_PARTNERS_WAIT_MS);
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function useTopPartners(): {
    card: Ref<TopPartners | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
} {
    const card = ref<TopPartners | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await withDeadline(fetchTopPartners());
            } catch (error) {
                console.warn('[dashboard] could not load the top partners:', error);
                return null;
            }
        },
        result => {
            card.value = result;
            failed.value = result === null;
        },
    );
    void run();
    return { card, loading, failed };
}
