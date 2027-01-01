import { ref, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchSalesConcentration, type SalesConcentration } from '../api/salesConcentration';

// The tile never waits longer than this: a late answer is the unavailable notice, not an endless skeleton.
export const SALES_CONCENTRATION_WAIT_MS = 15_000;

function withDeadline<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error('sales concentration timeout')),
            SALES_CONCENTRATION_WAIT_MS,
        );
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function useSalesConcentration(): {
    card: Ref<SalesConcentration | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
} {
    const card = ref<SalesConcentration | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await withDeadline(fetchSalesConcentration());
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
