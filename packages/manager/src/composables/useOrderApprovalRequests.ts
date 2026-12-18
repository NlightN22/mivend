import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { applyApprovalHolds } from '../utils/approvalHolds';
import type { FindingConsequence } from '../utils/findingConsequence';
import type { OrderCheckFinding } from '../utils/orderCheckMessages';
import { fetchOrderApprovalItems, type ExternalApprovalItem } from '../api/externalApprovalList';

export function useOrderApprovalRequests(
    orderId: () => string,
    state: () => string | null | undefined,
    findings: () => OrderCheckFinding[],
    policy: () => Map<string, FindingConsequence>,
): {
    items: Ref<ExternalApprovalItem[]>;
    consequences: ComputedRef<Map<string, FindingConsequence>>;
} {
    const items = ref<ExternalApprovalItem[]>([]);
    watch(
        () => [orderId(), state()] as const,
        async ([id]) => {
            const next = await fetchOrderApprovalItems(id);
            if (id === orderId()) items.value = next;
        },
        { immediate: true },
    );
    const consequences = computed(() => applyApprovalHolds(policy(), findings(), items.value));
    return { items, consequences };
}
