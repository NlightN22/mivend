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
    failed: Ref<boolean>;
    reload: () => Promise<void>;
} {
    const items = ref<ExternalApprovalItem[]>([]);
    const failed = ref(false);
    async function reload(): Promise<void> {
        const id = orderId();
        try {
            const next = await fetchOrderApprovalItems(id);
            if (id !== orderId()) return;
            items.value = next;
            failed.value = false;
        } catch {
            if (id === orderId()) failed.value = true;
        }
    }
    watch(
        () => [orderId(), state()] as const,
        ([id], previous) => {
            if (previous && previous[0] !== id) items.value = [];
            void reload();
        },
        { immediate: true },
    );
    const consequences = computed(() => applyApprovalHolds(policy(), findings(), items.value));
    return { items, consequences, failed, reload };
}
