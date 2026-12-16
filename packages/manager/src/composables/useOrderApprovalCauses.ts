import { ref, watch, type Ref } from 'vue';
import { fetchOrderApprovalCauses, type OrderApprovalCause } from '../api/orderApprovalCauses';
import { tr } from '../utils/lazyLabels';

export interface UseOrderApprovalCauses {
    causes: Ref<OrderApprovalCause[] | null>;
    error: Ref<string>;
    refresh: () => Promise<void>;
}

// Null until the staff ran the recompute: the list is the answer of that run, not a standing panel.
export function useOrderApprovalCauses(orderId: Ref<string>): UseOrderApprovalCauses {
    const causes = ref<OrderApprovalCause[] | null>(null);
    const error = ref('');

    async function refresh(): Promise<void> {
        error.value = '';
        try {
            causes.value = await fetchOrderApprovalCauses(orderId.value);
        } catch (e) {
            causes.value = null;
            error.value =
                e instanceof Error ? e.message : tr('orderDetail.approvalCauses.loadFailed');
        }
    }

    watch(orderId, () => {
        causes.value = null;
        error.value = '';
    });

    return { causes, error, refresh };
}
