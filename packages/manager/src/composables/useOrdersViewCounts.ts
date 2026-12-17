import { onMounted, ref, watch, type Ref } from 'vue';
import { useDebouncedCallback, useLatestRequest } from '@mivend/ui-kit';
import { fetchOrdersViewCounts, type OrdersViewCounts } from '../api/orders-counts';
import type { OrdersListFilters } from '../api/orders-list';
import { useOrderStatusesStore } from '../stores/orderStatuses';

export interface OrdersViewCountsState {
    counts: Ref<OrdersViewCounts | null>;
    loading: Ref<boolean>;
}

// Chip counts follow the list's search and conditions; a failure keeps the previous numbers.
export function useOrdersViewCounts(
    customerId: string | undefined,
    filters: Ref<OrdersListFilters>,
    presetManagerId?: string,
): OrdersViewCountsState {
    const statuses = useOrderStatusesStore();
    const counts = ref<OrdersViewCounts | null>(null);

    const { loading, run } = useLatestRequest(
        async () => {
            await statuses.load();
            return fetchOrdersViewCounts(
                filters.value,
                customerId,
                statuses.rejectedCodes,
                new Date(),
                presetManagerId,
                statuses.noReserveCodes,
            );
        },
        result => {
            counts.value = result.counts;
        },
    );
    function refresh(): void {
        run().catch(e => {
            console.warn('[orders] could not load view counts:', e);
        });
    }
    const refreshSoon = useDebouncedCallback(refresh, 250);

    watch(
        () => [filters.value.search, filters.value.conditions],
        () => refreshSoon(),
    );
    onMounted(refresh);

    return { counts, loading };
}
