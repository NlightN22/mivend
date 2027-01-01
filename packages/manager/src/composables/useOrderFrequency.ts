import { ref, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchOrderFrequency, type OrderFrequency } from '../api/orderFrequency';

// A late answer is the unavailable notice, not an endless skeleton.
export const ORDER_FREQUENCY_WAIT_MS = 15_000;

function withDeadline<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error('order frequency timeout')),
            ORDER_FREQUENCY_WAIT_MS,
        );
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function useOrderFrequency(limit?: number): {
    card: Ref<OrderFrequency | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
} {
    const card = ref<OrderFrequency | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await withDeadline(fetchOrderFrequency(limit));
            } catch {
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
