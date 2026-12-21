import { computed, onMounted, ref, type ComputedRef } from 'vue';
import { fetchPendingTradingPointChanges, type PendingTradingPointChange } from '../api/customers';

export function usePendingTradingPointChanges(): {
    byPoint: ComputedRef<Map<string, PendingTradingPointChange>>;
} {
    const changes = ref<PendingTradingPointChange[]>([]);
    const byPoint = computed(() => new Map(changes.value.map(c => [c.tradingPointId, c])));

    onMounted(async () => {
        changes.value = await fetchPendingTradingPointChanges().catch(() => []);
    });

    return { byPoint };
}
