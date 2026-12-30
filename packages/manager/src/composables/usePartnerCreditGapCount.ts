import { ref, watch, type Ref } from 'vue';
import { fetchCreditTermGaps } from '../api/creditTermGaps';

// How many payment term gaps the partner has, read with the worklist query; a failed read shows no count.
export function usePartnerCreditGapCount(
    partnerId: () => string,
    enabled: () => boolean,
): Ref<number> {
    const count = ref(0);
    watch(
        [partnerId, enabled],
        async ([id, on]) => {
            count.value = 0;
            if (!on) return;
            try {
                count.value = (
                    await fetchCreditTermGaps({ partnerId: { in: [id] } }, 0, 0)
                ).totalItems;
            } catch (e) {
                console.warn('[partners] could not count the payment term gaps:', e);
            }
        },
        { immediate: true },
    );
    return count;
}
