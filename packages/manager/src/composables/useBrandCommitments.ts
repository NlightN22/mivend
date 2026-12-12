import { ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchBrandCommitments, type BrandCommitment } from '../api/counterpartyBrandCommitments';

export function useBrandCommitments(counterpartyId: () => string): {
    rows: Ref<readonly BrandCommitment[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
} {
    const rows = shallowRef<readonly BrandCommitment[]>([]);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async (id: string) => {
            try {
                return await fetchBrandCommitments(id);
            } catch (e) {
                console.warn('[customers] could not load the brand commitments:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            rows.value = result ?? [];
        },
    );
    const reload = (): void => void run(counterpartyId());
    watch(counterpartyId, reload, { immediate: true });
    return { rows, loading, failed, reload };
}
