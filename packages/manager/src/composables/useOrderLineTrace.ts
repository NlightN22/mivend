import { ref, type Ref } from 'vue';
import { fetchOrderLineTraces, type LineDecisionTrace } from '../api/orderLineDecisionTrace';
import { traceByLine } from '../utils/priceTraceView';

export interface UseOrderLineTrace {
    byLine: Ref<Map<string, LineDecisionTrace>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
}

// Read-only: the stored decision of the newest confirmation set, fetched when a panel opens.
export function useOrderLineTrace(orderId: () => string): UseOrderLineTrace {
    const byLine = ref<Map<string, LineDecisionTrace>>(new Map());
    const loading = ref(false);
    const failed = ref(false);
    let seq = 0;

    async function load(): Promise<void> {
        const mine = (seq += 1);
        loading.value = true;
        failed.value = false;
        try {
            const rows = await fetchOrderLineTraces(orderId());
            if (mine === seq) byLine.value = traceByLine(rows);
        } catch {
            if (mine === seq) failed.value = true;
        } finally {
            if (mine === seq) loading.value = false;
        }
    }

    return { byLine, loading, failed, load };
}
