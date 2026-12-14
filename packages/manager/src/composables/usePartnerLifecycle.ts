import { onMounted, ref, watch, type Ref } from 'vue';
import {
    fetchLifecycleReasons,
    fetchLifecycleTransitions,
    type PartnerLifecycleTransition,
} from '../api/partnerLifecycle';

const SHOWN = 10;

export interface PartnerLifecycleBlockState {
    transitions: Ref<PartnerLifecycleTransition[]>;
    totalItems: Ref<number>;
    reasons: Ref<string[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export function usePartnerLifecycle(partnerId: Ref<string>): PartnerLifecycleBlockState {
    const transitions = ref<PartnerLifecycleTransition[]>([]);
    const totalItems = ref(0);
    const reasons = ref<string[]>([]);
    const loading = ref(false);
    const failed = ref(false);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            const [page, codes] = await Promise.all([
                fetchLifecycleTransitions(partnerId.value, SHOWN),
                fetchLifecycleReasons(),
            ]);
            transitions.value = page.items;
            totalItems.value = page.totalItems;
            reasons.value = codes;
        } catch (e) {
            console.warn('[partners] could not load the lifecycle history:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    onMounted(reload);
    watch(partnerId, reload);
    return { transitions, totalItems, reasons, loading, failed, reload };
}
