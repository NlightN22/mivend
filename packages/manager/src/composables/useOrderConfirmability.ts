import { ref, watch, type Ref } from 'vue';
import { fetchOrderConfirmability } from '../api/reservation';
import type { OrderDetail } from '../api/orderDetail';
import type { ConfirmAnswer } from '../utils/confirmControl';

// Asked again on every reload of the order; only the answer to the latest question is kept.
export function useOrderConfirmability(
    order: Ref<OrderDetail | null>,
    enabled: () => boolean,
): Ref<ConfirmAnswer> {
    const answer = ref<ConfirmAnswer>(null);
    let latest = 0;
    watch(
        [order, enabled],
        async ([current], previous) => {
            const request = ++latest;
            if (current?.id !== previous?.[0]?.id) answer.value = null;
            if (!current || !enabled()) return;
            const result = await fetchOrderConfirmability(current.id).catch(
                () => 'unavailable' as const,
            );
            if (request === latest) answer.value = result;
        },
        { immediate: true },
    );
    return answer;
}
