import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSalesDynamics,
    type SalesDynamicsCard,
    type SalesDynamicsSubject,
} from '../api/salesDynamics';

export function useSalesDynamics(
    subject: SalesDynamicsSubject,
    id: Ref<string>,
    brandNames: Ref<string[]>,
): { card: Ref<SalesDynamicsCard | null>; loading: Ref<boolean>; failed: Ref<boolean> } {
    const card = ref<SalesDynamicsCard | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchSalesDynamics(subject, id.value, brandNames.value);
            } catch {
                return null;
            }
        },
        result => {
            card.value = result;
            failed.value = result === null;
        },
    );
    watch([id, brandNames], () => void run(), { immediate: true, deep: true });
    return { card, loading, failed };
}
