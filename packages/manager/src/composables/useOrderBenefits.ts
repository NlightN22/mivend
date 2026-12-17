import { ref, type Ref } from 'vue';
import { fetchOrderBenefits, type OrderBenefits } from '../api/orderBenefits';

export interface UseOrderBenefits {
    benefits: Ref<OrderBenefits | null>;
    failed: Ref<boolean>;
    refresh: () => Promise<void>;
}

export function useOrderBenefits(orderId: Ref<string>): UseOrderBenefits {
    const benefits = ref<OrderBenefits | null>(null);
    const failed = ref(false);
    let latest = 0;

    async function refresh(): Promise<void> {
        if (!orderId.value) return;
        const mine = ++latest;
        try {
            const result = await fetchOrderBenefits(orderId.value);
            if (mine !== latest) return;
            benefits.value = result;
            failed.value = false;
        } catch (e) {
            if (mine !== latest) return;
            console.warn('[orders] could not load the order benefits:', e);
            failed.value = true;
        }
    }

    return { benefits, failed, refresh };
}
